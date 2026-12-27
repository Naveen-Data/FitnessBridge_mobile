import ExpoModulesCore
import HealthKit
import CoreBluetooth

private enum Metric: String, CaseIterable {
  case steps, activeCalories, heartRate, restingHeartRate, hrv, sleep, oxygen, weight, workout

  var type: HKSampleType {
    switch self {
    case .steps: return HKQuantityType(.stepCount)
    case .activeCalories: return HKQuantityType(.activeEnergyBurned)
    case .heartRate: return HKQuantityType(.heartRate)
    case .restingHeartRate: return HKQuantityType(.restingHeartRate)
    case .hrv: return HKQuantityType(.heartRateVariabilitySDNN)
    case .oxygen: return HKQuantityType(.oxygenSaturation)
    case .weight: return HKQuantityType(.bodyMass)
    case .sleep: return HKCategoryType(.sleepAnalysis)
    case .workout: return HKObjectType.workoutType()
    }
  }

  var units: (HKUnit, String) {
    switch self {
    case .steps: return (.count(), "count")
    case .activeCalories: return (.kilocalorie(), "kcal")
    case .heartRate, .restingHeartRate: return (.count().unitDivided(by: .minute()), "bpm")
    case .hrv: return (.secondUnit(with: .milli), "ms")
    case .oxygen: return (.percent(), "%")
    case .weight: return (.gramUnit(with: .kilo), "kg")
    default: return (.minute(), "min")
    }
  }

  func encode(_ sample: HKSample) -> [String: Any]? {
    let iso = ISO8601DateFormatter()
    iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    var row: [String: Any] = [
      "uuid": sample.uuid.uuidString, "metric": rawValue,
      "start": iso.string(from: sample.startDate), "end": iso.string(from: sample.endDate),
      "source": sample.sourceRevision.source.bundleIdentifier, "unit": units.1
    ]
    if let q = sample as? HKQuantitySample {
      row["value"] = q.quantity.doubleValue(for: units.0) * (self == .oxygen ? 100 : 1)
    } else if let sleep = sample as? HKCategorySample {
      let stages = [0:"inBed", 1:"asleep", 2:"awake", 3:"core", 4:"deep", 5:"rem"]
      guard let stage = stages[sleep.value] else { return nil }
      row["stage"] = stage
      row["value"] = sleep.endDate.timeIntervalSince(sleep.startDate) / 60
    } else if let workout = sample as? HKWorkout {
      row["value"] = workout.duration / 60
      switch workout.workoutActivityType {
      case .running: row["workout"] = "Running"
      case .walking: row["workout"] = "Walking"
      case .cycling: row["workout"] = "Cycling"
      case .traditionalStrengthTraining, .functionalStrengthTraining: row["workout"] = "Strength training"
      default: row["workout"] = "Workout #\(workout.workoutActivityType.rawValue)"
      }
    }
    return row
  }
}

public final class FitnessHealthModule: Module {
  private let store = HKHealthStore()
  private var observers: [HKObserverQuery] = []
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

    AsyncFunction("readPage") { (name: String, encoded: String?, limit: Int, promise: Promise) in
      guard let metric = Metric(rawValue: name), (1...500).contains(limit) else {
        promise.reject("INPUT", "Invalid Health query.")
        return
      }
      var anchor: HKQueryAnchor?
      if let encoded {
        guard let data = Data(base64Encoded: encoded),
          let decoded = try? NSKeyedUnarchiver.unarchivedObject(ofClass: HKQueryAnchor.self, from: data)
        else {
          promise.reject("ANCHOR", "Invalid sync position. Reset sync.")
          return
        }
        anchor = decoded
      }
      let query = HKAnchoredObjectQuery(type: metric.type, predicate: nil, anchor: anchor, limit: limit) {
        _, samples, deletes, next, error in
        guard error == nil, let next,
          let data = try? NSKeyedArchiver.archivedData(withRootObject: next, requiringSecureCoding: true)
        else {
          promise.reject("READ", "Could not read \(name). Unlock iPhone and check Health access.")
          return
        }
        let added = samples ?? []
        let removed = deletes ?? []
        promise.resolve([
          "samples": added.compactMap(metric.encode),
          "deletedIds": removed.map { $0.uuid.uuidString },
          "nextAnchor": data.base64EncodedString(),
          "hasMore": added.count + removed.count >= limit
        ] as [String: Any])
      }
      self.store.execute(query)
    }

    AsyncFunction("enableBackground") { () async throws in
      guard self.observers.isEmpty else { return }
      for metric in Metric.allCases {
        let query = HKObserverQuery(sampleType: metric.type, predicate: nil) { [weak self] _, done, error in
          if error == nil { self?.sendEvent("changed", [:]) }
          done()
        }
        self.store.execute(query)
        self.observers.append(query)
        do {
          try await self.store.enableBackgroundDelivery(for: metric.type, frequency: .hourly)
        } catch {
          self.stopObservers()
          throw error
        }
      }
    }

    OnDestroy { self.stopObservers() }
  }

  private func stopObservers() {
    observers.forEach { store.stop($0) }
    observers.removeAll()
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
