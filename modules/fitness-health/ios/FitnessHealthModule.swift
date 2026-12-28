import ExpoModulesCore
import HealthKit
import CoreBluetooth

public final class FitnessHealthModule: Module {
  private let store = HKHealthStore()
  private var bluetooth: HelioBluetooth?

  public func definition() -> ModuleDefinition {
    Name("FitnessHealth")
    Events("changed")
    Events("bluetoothHeartRate", "bluetoothStatus")

    AsyncFunction("scanBluetooth") { () async throws -> [String: Any] in
      if self.bluetooth == nil {
        self.bluetooth = HelioBluetooth(
          onRate: { bpm, rr in self.sendEvent("bluetoothHeartRate", ["bpm": bpm, "rrIntervals": rr]) },
          onStatus: { state, message in self.sendEvent("bluetoothStatus", ["state": state, "message": message]) }
        )
      }
      return try await self.bluetooth!.scanAndConnect()
    }
    AsyncFunction("stopBluetooth") { () in self.bluetooth?.stop() }
    AsyncFunction("restoreBluetooth") { () -> Bool in
      if self.bluetooth == nil {
        self.bluetooth = HelioBluetooth(
          onRate: { bpm, rr in self.sendEvent("bluetoothHeartRate", ["bpm": bpm, "rrIntervals": rr]) },
          onStatus: { state, message in self.sendEvent("bluetoothStatus", ["state": state, "message": message]) }
        )
      }
      self.bluetooth!.reconnectLastPeripheral()
      return self.bluetooth!.hasConnection
    }

    AsyncFunction("requestReadAccess") { (promise: Promise) in
      guard HKHealthStore.isHealthDataAvailable() else {
        promise.reject("UNAVAILABLE", "Apple Health is unavailable.")
        return
      }
      let types = Set<HKObjectType>(Metric.allCases.map { $0.type })
      self.store.requestAuthorization(toShare: [], read: types) { success, _ in
        if success { promise.resolve(nil) }
        else { promise.reject("ACCESS", "Could not request Health access. Check signing and Health settings.") }
      }
    }

    OnCreate { [weak self] in
      Task { @MainActor in
        FitnessSync.shared.onChange = { self?.sendEvent("changed", [:]) }
      }
    }

    AsyncFunction("configureSync") { (url: String, token: String, enabled: Bool, anchors: [String: String], promise: Promise) in
      Task { @MainActor in
        do { promise.resolve(try await FitnessSync.shared.configure(url: url, token: token, enabled: enabled, anchors: anchors)) }
        catch { promise.reject("SYNC", syncMessage(error)) }
      }
    }

    AsyncFunction("syncNow") { (promise: Promise) in
      Task { @MainActor in
        do { promise.resolve(try await FitnessSync.shared.syncAll()) }
        catch { promise.reject("SYNC", syncMessage(error)) }
      }
    }
  }
}

private final class HelioBluetooth: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
  private let onRate: (Int, [Double]) -> Void
  private let onStatus: (String, String) -> Void
  private var central: CBCentralManager!
  private var peripheral: CBPeripheral?
  private var continuation: CheckedContinuation<[String: Any], Error>?
  private var timeout: DispatchWorkItem?
  private let hrService = CBUUID(string: "180D")
  private let hrMeasurement = CBUUID(string: "2A37")
  private let deviceName = "helio"
  var hasConnection: Bool { peripheral?.state == .connected }

  init(onRate: @escaping (Int, [Double]) -> Void, onStatus: @escaping (String, String) -> Void) {
    self.onRate = onRate
    self.onStatus = onStatus
    super.init()
    central = CBCentralManager(
      delegate: self,
      queue: .main,
      options: [CBCentralManagerOptionRestoreIdentifierKey: "com.naveendata.fitnessbridge.helio-central"]
    )
  }

  func scanAndConnect() async throws -> [String: Any] {
    if central.state != .poweredOn {
      throw NSError(domain: "FitnessBluetooth", code: 1, userInfo: [NSLocalizedDescriptionKey: "Turn on Bluetooth and try again."])
    }
    onStatus("scanning", "Looking for Helio Strap")
    central.scanForPeripherals(withServices: [hrService], options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
    return try await withCheckedThrowingContinuation { continuation in
      self.continuation = continuation
      let item = DispatchWorkItem { [weak self] in
        guard let self, let continuation = self.continuation else { return }
        self.continuation = nil
        self.central.stopScan()
        continuation.resume(throwing: NSError(domain: "FitnessBluetooth", code: 2, userInfo: [NSLocalizedDescriptionKey: "Helio Strap not found. Wake the strap and try again."]))
      }
      timeout = item
      DispatchQueue.main.asyncAfter(deadline: .now() + 20, execute: item)
    }
  }

  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    if central.state != .poweredOn { onStatus("unavailable", "Bluetooth is unavailable or turned off.") }
  }

  func centralManager(_ central: CBCentralManager, willRestoreState dict: [String : Any]) {
    if let restored = dict[CBCentralManagerRestoredStatePeripheralsKey] as? [CBPeripheral],
       let peripheral = restored.first {
      self.peripheral = peripheral
      peripheral.delegate = self
      onStatus("connected", "Restored Bluetooth connection.")
      if let service = peripheral.services?.first(where: { $0.uuid == hrService }) {
        peripheral.discoverCharacteristics([hrMeasurement], for: service)
      } else {
        peripheral.discoverServices([hrService])
      }
    }
  }

  func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
    let names = [peripheral.name, advertisementData[CBAdvertisementDataLocalNameKey] as? String].compactMap { $0?.lowercased() }
    guard names.contains(where: { $0.contains(deviceName) }) else { return }
    central.stopScan()
    self.peripheral = peripheral
    peripheral.delegate = self
    onStatus("connecting", "Connecting to Helio Strap")
    central.connect(peripheral)
  }

  func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
    onStatus("connected", "Connected. Discovering heart-rate service.")
    peripheral.discoverServices([hrService])
  }

  func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
    fail(error ?? NSError(domain: "FitnessBluetooth", code: 3, userInfo: [NSLocalizedDescriptionKey: "Could not connect to strap."]))
  }

  func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
    onStatus("disconnected", "Bluetooth connection ended.")
  }

  func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
    guard error == nil, let service = peripheral.services?.first(where: { $0.uuid == hrService }) else {
      fail(error ?? NSError(domain: "FitnessBluetooth", code: 4, userInfo: [NSLocalizedDescriptionKey: "Strap does not expose the standard heart-rate service."]))
      return
    }
    peripheral.discoverCharacteristics([hrMeasurement], for: service)
  }

  func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
    guard error == nil, let characteristic = service.characteristics?.first(where: { $0.uuid == hrMeasurement }) else {
      fail(error ?? NSError(domain: "FitnessBluetooth", code: 5, userInfo: [NSLocalizedDescriptionKey: "Heart-rate measurement characteristic is unavailable."]))
      return
    }
    if !characteristic.isNotifying {
      peripheral.setNotifyValue(true, for: characteristic)
    }
    timeout?.cancel()
    if let continuation {
      self.continuation = nil
      continuation.resume(returning: ["name": peripheral.name ?? "Helio Strap", "identifier": peripheral.identifier.uuidString])
    }
    onStatus("connected", "Listening for heart-rate measurements.")
  }

  func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
    guard error == nil, let data = characteristic.value, data.count >= 2 else { return }
    let flags = data[0]
    var offset = 1
    let bpm: Int
    if flags & 0x01 != 0 {
      guard data.count >= offset + 2 else { return }
      bpm = Int(data[offset]) | (Int(data[offset + 1]) << 8)
      offset += 2
    } else {
      bpm = Int(data[offset])
      offset += 1
    }
    guard bpm > 0, bpm < 255 else { return }
    var rr: [Double] = []
    if flags & 0x10 != 0 {
      while offset + 1 < data.count {
        let raw = UInt16(data[offset]) | (UInt16(data[offset + 1]) << 8)
        rr.append(Double(raw) * 1000 / 1024)
        offset += 2
      }
    }
    onRate(bpm, rr)
  }

  func stop() {
    timeout?.cancel()
    central.stopScan()
    if let peripheral { central.cancelPeripheralConnection(peripheral) }
    onStatus("stopped", "Bluetooth monitoring stopped.")
  }

  private func fail(_ error: Error) {
    timeout?.cancel()
    if let continuation {
      self.continuation = nil
      continuation.resume(throwing: error)
    }
    onStatus("error", error.localizedDescription)
  }

  func reconnectLastPeripheral() {
    guard central.state == .poweredOn else { return }
    if let peripheral, peripheral.state != .disconnected {
      if peripheral.state == .connected {
        peripheral.discoverServices([hrService])
      }
      return
    }
    central.scanForPeripherals(withServices: [hrService], options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
    onStatus("scanning", "Looking for the strap in the background.")
  }
}
