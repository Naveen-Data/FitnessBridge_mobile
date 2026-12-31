import ExpoModulesCore
import HealthKit
import CoreBluetooth
import UserNotifications

public final class FitnessHealthModule: Module {
  private let store = HKHealthStore()
  public func definition() -> ModuleDefinition {
    Name("FitnessHealth")
    Events("changed", "bluetoothHeartRate")
    OnCreate { [weak self] in
      WorkoutControl.onReading = { bpm, rr in self?.sendEvent("bluetoothHeartRate", ["bpm": bpm, "rrIntervals": rr]) }
    }

    // The strap is connected for the length of a workout; there is nothing to press.
    AsyncFunction("startWorkout") { (activity: String, high: Int, low: Int, gps: Bool, promise: Promise) in
      guard low > 0, high > low else {
        promise.reject("WORKOUT", "The break limit must be above the return limit.")
        return
      }
      UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { granted, _ in
        DispatchQueue.main.async {
          guard granted else {
            promise.reject("WORKOUT", "Allow notifications for FitnessBridge in iPhone Settings.")
            return
          }
          WorkoutControl.start(activity: activity, high: high, low: low, gps: gps)
          promise.resolve(nil)
        }
      }
    }
    AsyncFunction("routeImage") { (routes: [[[Double]]], title: String, stats: String, maxHeartRate: Double, promise: Promise) in
      Task {
        do { promise.resolve(try await RouteImage.make(routes: routes, title: title, stats: stats, maxHeartRate: maxHeartRate).absoluteString) }
        catch { promise.reject("ROUTE", syncMessage(error)) }
      }
    }
    AsyncFunction("pickPhotos") { (limit: Int, promise: Promise) in
      Task { @MainActor in
        guard let screen = self.appContext?.utilities?.currentViewController() else { return promise.resolve([[String: Any]]()) }
        do { promise.resolve(try await PhotoPicker.pick(limit: limit, over: screen)) }
        catch { promise.reject("PHOTOS", syncMessage(error)) }
      }
    }
    AsyncFunction("startBreak") { () in MainActor.assumeIsolated { _ = WorkoutControl.startBreak() } }.runOnQueue(.main)
    AsyncFunction("startSet") { () in MainActor.assumeIsolated { _ = WorkoutControl.startSet() } }.runOnQueue(.main)
    AsyncFunction("setRest") { (seconds: Int) in MainActor.assumeIsolated { WorkoutControl.setRest(seconds) } }.runOnQueue(.main)
    AsyncFunction("workoutStatus") { () -> [String: Any]? in
      guard var status = WorkoutMonitor.current?.summary(at: Date()) else { return nil }
      MainActor.assumeIsolated {
        if let problem = WorkoutControl.strap.problem { status["problem"] = problem }
        if WorkoutControl.route.recording {
          status["distance"] = WorkoutControl.route.distance
          status["movingSeconds"] = WorkoutControl.route.movingSeconds
          if let climb = WorkoutControl.route.climb { status["climb"] = climb }
          if let problem = WorkoutControl.route.problem { status["routeProblem"] = problem }
        }
      }
      return status
    }.runOnQueue(.main)
    AsyncFunction("stopWorkout") { () -> [String: Any]? in
      var status = WorkoutMonitor.current?.summary(at: Date())
      MainActor.assumeIsolated {
        if WorkoutControl.route.recording {
          status?["distance"] = WorkoutControl.route.distance
          status?["movingSeconds"] = WorkoutControl.route.movingSeconds
          status?["maxSpeed"] = WorkoutControl.route.maxSpeed
          if let climb = WorkoutControl.route.climb { status?["climb"] = climb }
          status?["route"] = WorkoutControl.route.route()
          WorkoutControl.route.stop()
        }
      }
      WorkoutMonitor.current = nil
      WorkoutAlerts.shared.clear()
      MainActor.assumeIsolated { WorkoutControl.save() }
      MainActor.assumeIsolated { WorkoutControl.strap.stop() }
      return status
    }.runOnQueue(.main)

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

/// Heart rate from the strap. Once started it keeps trying until stopped.
final class HelioBluetooth: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
  private let onRate: (Int, [Double]) -> Void
  private var central: CBCentralManager!
  private var peripheral: CBPeripheral?
  private var watchdog: Timer?
  private var lastReading = Date.distantPast
  private var wanted = false
  private let hrService = CBUUID(string: "180D")
  private let hrMeasurement = CBUUID(string: "2A37")
  private let savedStrap = "fitness.strap"

  var problem: String? {
    switch central.state {
    case .poweredOff: return "Turn on Bluetooth."
    case .unauthorized: return "Allow Bluetooth for FitnessBridge in iPhone Settings."
    default: return nil
    }
  }

  init(onRate: @escaping (Int, [Double]) -> Void) {
    self.onRate = onRate
    super.init()
    central = CBCentralManager(
      delegate: self,
      queue: .main,
      options: [CBCentralManagerOptionRestoreIdentifierKey: "com.naveendata.fitnessbridge.helio-central"]
    )
  }

  func start() {
    wanted = true
    watchdog?.invalidate()
    // No reading for a while, whatever the cause: start the connection over.
    watchdog = Timer.scheduledTimer(withTimeInterval: 20, repeats: true) { [weak self] _ in
      guard let self, Date().timeIntervalSince(self.lastReading) > 20 else { return }
      if let peripheral = self.peripheral, peripheral.state == .connected {
        self.central.cancelPeripheralConnection(peripheral)  // reconnects on disconnect
      } else {
        self.connect()
      }
    }
    connect()
  }

  func stop() {
    wanted = false
    watchdog?.invalidate()
    watchdog = nil
    guard central.state == .poweredOn else { return }
    central.stopScan()
    if let peripheral { central.cancelPeripheralConnection(peripheral) }
  }

  private func connect() {
    guard wanted, central.state == .poweredOn else { return }  // retried when Bluetooth is ready
    if peripheral == nil {
      let saved = UserDefaults.standard.string(forKey: savedStrap).flatMap(UUID.init(uuidString:))
      // A strap another app already holds does not advertise, so ask iOS for it too.
      peripheral = saved.flatMap { central.retrievePeripherals(withIdentifiers: [$0]).first }
        ?? central.retrieveConnectedPeripherals(withServices: [hrService]).first { isStrap($0.name) }
    }
    guard let peripheral else {
      central.scanForPeripherals(withServices: [hrService])
      return
    }
    peripheral.delegate = self
    // A pending connect has no timeout: it completes when the strap is back in range.
    if peripheral.state == .connected { peripheral.discoverServices([hrService]) }
    else { central.connect(peripheral) }
  }

  private func isStrap(_ name: String?) -> Bool { name?.lowercased().contains("helio") == true }

  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    if wanted { connect() } else { stop() }  // drops a link restored from an earlier launch
  }

  func centralManager(_ central: CBCentralManager, willRestoreState dict: [String : Any]) {
    peripheral = (dict[CBCentralManagerRestoredStatePeripheralsKey] as? [CBPeripheral])?.first
    peripheral?.delegate = self
  }

  func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
    guard isStrap(peripheral.name) || isStrap(advertisementData[CBAdvertisementDataLocalNameKey] as? String) else { return }
    central.stopScan()
    self.peripheral = peripheral
    connect()
  }

  func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
    UserDefaults.standard.set(peripheral.identifier.uuidString, forKey: savedStrap)
    peripheral.discoverServices([hrService])
  }

  func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
    connect()
  }

  func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
    connect()
  }

  // A failure here leaves no readings, so the watchdog reconnects.
  func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
    guard let service = peripheral.services?.first(where: { $0.uuid == hrService }) else { return }
    peripheral.discoverCharacteristics([hrMeasurement], for: service)
  }

  func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
    guard let characteristic = service.characteristics?.first(where: { $0.uuid == hrMeasurement }) else { return }
    peripheral.setNotifyValue(true, for: characteristic)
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
    lastReading = Date()
    onRate(bpm, rr)
  }

}
