import ExpoModulesCore
import HealthKit
import Security
import UIKit
import UserNotifications
import os

enum Metric: String, CaseIterable {
  case steps, activeCalories, heartRate, restingHeartRate, hrv, sleep, weight, workout

  var type: HKSampleType {
    switch self {
    case .steps: return HKQuantityType(.stepCount)
    case .activeCalories: return HKQuantityType(.activeEnergyBurned)
    case .heartRate: return HKQuantityType(.heartRate)
    case .restingHeartRate: return HKQuantityType(.restingHeartRate)
    case .hrv: return HKQuantityType(.heartRateVariabilitySDNN)
    case .weight: return HKQuantityType(.bodyMass)
    case .sleep: return HKCategoryType(.sleepAnalysis)
    case .workout: return HKObjectType.workoutType()
    }
  }

  // Zepp's API also supplies these, so Apple Health is only their backup.
  var coveredByZepp: Bool { self != .weight }

  var units: (HKUnit, String) {
    switch self {
    case .steps: return (.count(), "count")
    case .activeCalories: return (.kilocalorie(), "kcal")
    case .heartRate, .restingHeartRate: return (.count().unitDivided(by: .minute()), "bpm")
    case .hrv: return (.secondUnit(with: .milli), "ms")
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
      row["value"] = q.quantity.doubleValue(for: units.0)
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

struct SyncError: Error {
  let message: String
  init(_ message: String) { self.message = message }
}

func syncMessage(_ error: Error) -> String {
  (error as? SyncError)?.message ?? "Could not sync Apple Health."
}

struct SyncConfig: Codable {
  let url: String
  let token: String
  var enabled: Bool
}

private enum Keychain {
  private static func base() -> [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "fitnessbridge.sync",
      kSecAttrAccount as String: "config",
    ]
  }

  static func load() -> SyncConfig? {
    var query = base()
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    var item: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
    return try? JSONDecoder().decode(SyncConfig.self, from: data)
  }

  static func save(_ config: SyncConfig) throws {
    let data = try JSONEncoder().encode(config)
    let values: [String: Any] = [
      kSecValueData as String: data,
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
    ]
    var status = SecItemUpdate(base() as CFDictionary, values as CFDictionary)
    if status == errSecItemNotFound {
      var attributes = base()
      attributes.merge(values) { _, new in new }
      status = SecItemAdd(attributes as CFDictionary, nil)
    }
    guard status == errSecSuccess else { throw SyncError("Could not save sync settings.") }
  }
}

private final class SyncRedirectBlocker: NSObject, URLSessionTaskDelegate {
  func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }
}

@MainActor private final class ObserverCompletion {
  private var done: (() -> Void)?
  init(_ done: @escaping () -> Void) { self.done = done }
  func run() {
    let call = done
    done = nil
    call?()
  }
}

// ponytail: one main-actor engine; per-metric serial keys, no locks. Observers wait behind a manual sync of the same metric.
@MainActor final class FitnessSync {
  static let shared = FitnessSync()
  nonisolated private static let log = Logger(subsystem: "com.naveendata.fitnessbridge", category: "sync")
  private static let limit = 300
  private static let noRedirect = SyncRedirectBlocker()

  let store = HKHealthStore()
  var onChange: (() -> Void)?
  private let serial = Serial()
  private let defaults = UserDefaults.standard
  private var observers: [HKObserverQuery] = []
  private var queuedObservers: Set<Metric> = []
  private var rerun: Set<Metric> = []
  private var zeppCheck: (server: [String], at: Date, task: Task<Date?, Never>)?

  func startObservers() {
    guard observers.isEmpty, let config = Keychain.load(), config.enabled else { return }
    for metric in Metric.allCases {
      let query = HKObserverQuery(sampleType: metric.type, predicate: nil) { _, done, error in
        guard error == nil else {
          FitnessSync.log.error("Health observer error for \(metric.rawValue, privacy: .public)")
          done()
          return
        }
        Task { @MainActor in FitnessSync.shared.observerFired(metric, done: done) }
      }
      store.execute(query)
      observers.append(query)
    }
  }

  private func observerFired(_ metric: Metric, done: @escaping () -> Void) {
    let completion = ObserverCompletion(done)
    guard queuedObservers.insert(metric).inserted else {
      // Samples may land after the running job's last page, so run once more.
      rerun.insert(metric)
      completion.run()
      return
    }
    Task { @MainActor in
      let timer = Task { @MainActor in
        try? await Task.sleep(nanoseconds: 25_000_000_000)
        completion.run()
      }
      await observed(metric)
      queuedObservers.remove(metric)
      completion.run()
      timer.cancel()
      if rerun.remove(metric) != nil { observerFired(metric, done: {}) }
    }
  }

  func configure(url: String, token: String, enabled: Bool, anchors: [String: String]) async throws -> String? {
    // A failed save must not leave observers uploading to the previous server.
    stopObservers()
    let tokenChanged = Keychain.load().map { $0.url == url && $0.token != token } ?? false
    try Keychain.save(SyncConfig(url: url, token: token, enabled: enabled))
    if tokenChanged {
      for metric in Metric.allCases { defaults.removeObject(forKey: anchorKey(metric)) }
    } else {
      for (name, encoded) in anchors {
        guard let metric = Metric(rawValue: name), (defaults.dictionary(forKey: anchorKey(metric))?["url"] as? String) != url else { continue }
        defaults.set(["url": url, "anchor": encoded], forKey: anchorKey(metric))
      }
    }
    if enabled {
      startObservers()
      do {
        for metric in Metric.allCases {
          try await store.enableBackgroundDelivery(for: metric.type, frequency: .hourly)
        }
      } catch {
        try? Keychain.save(SyncConfig(url: url, token: token, enabled: false))
        try? await store.disableAllBackgroundDelivery()
        stopObservers()
        throw SyncError("Could not turn on Apple Health background updates. Check Health access.")
      }
    } else {
      stopObservers()
      try? await store.disableAllBackgroundDelivery()
    }
    return lastSync(url: url)
  }

  func syncAll() async throws -> String {
    guard let config = Keychain.load() else { throw SyncError("Connect the server first.") }
    var firstError: Error?
    zeppCheck = nil  // ask afresh, once for all the metrics below
    for metric in Metric.allCases {
      do {
        _ = try await serial.run(metric.rawValue) { () async throws -> (uploaded: Int, complete: Bool) in
          try await self.syncMetric(metric, expected: config, deadline: nil)
        }
      } catch {
        firstError = firstError ?? error
      }
    }
    if let firstError { throw firstError }
    let time = Date()
    recordLastSync(url: config.url, time: time)
    return Self.iso().string(from: time)
  }

  private func observed(_ metric: Metric) async {
    do {
      let result = try await serial.run(metric.rawValue) { () async throws -> (uploaded: Int, complete: Bool) in
        guard let config = Keychain.load(), config.enabled else { return (uploaded: 0, complete: false) }
        let deadline = Date().addingTimeInterval(15)
        let result = try await self.syncMetric(metric, expected: config, deadline: deadline)
        if result.complete { self.recordLastSync(url: config.url, time: Date()) }
        return result
      }
      if result.uploaded > 0 { onChange?() }
    } catch {
      FitnessSync.log.error("Background Health sync failed: \(syncMessage(error), privacy: .public)")
    }
  }

  private func syncMetric(_ metric: Metric, expected: SyncConfig, deadline: Date?) async throws -> (uploaded: Int, complete: Bool) {
    let observer = deadline != nil
    var from: Date?
    if metric.coveredByZepp {
      // Zepp is working: upload nothing and leave the position for a later failure.
      guard let failure = await sharedZeppFailureStart(expected, observer: observer) else { return (0, true) }
      from = failure
    }
    var stored = storedAnchor(metric, url: expected.url)
    var uploaded = 0
    while true {
      if let deadline, Date() >= deadline { return (uploaded, false) }
      try checkConfig(expected, observer: observer)
      let anchor = try stored.map { try unarchive($0) }
      let page = try await fetchPage(metric, anchor: anchor, from: from)
      let hasMore = page.added.count + page.removed.count >= Self.limit
      let samples = page.added.compactMap(metric.encode)
      let deleted = page.removed.map { $0.uuid.uuidString }
      if !samples.isEmpty || !deleted.isEmpty {
        try await upload(metric, samples: samples, deleted: deleted, config: expected, observer: observer)
        uploaded += samples.count + deleted.count
      }
      if hasMore && page.next == stored { throw SyncError("Health sync stalled. Retry sync.") }
      defaults.set(["url": expected.url, "anchor": page.next.base64EncodedString()], forKey: anchorKey(metric))
      stored = page.next
      if !hasMore { return (uploaded, true) }
    }
  }

  /// One answer serves every metric for a minute, as observers tend to fire together.
  private func sharedZeppFailureStart(_ config: SyncConfig, observer: Bool) async -> Date? {
    let server = [config.url, config.token]
    if let zeppCheck, zeppCheck.server == server, Date().timeIntervalSince(zeppCheck.at) < 60 {
      return await zeppCheck.task.value
    }
    let task = Task { await self.zeppFailureStart(config, observer: observer) }
    zeppCheck = (server, Date(), task)
    return await task.value
  }

  /// Where the Apple Health backup starts, or nil while Zepp is working. It begins the
  /// evening before the failure so that day's totals and night are complete.
  private func zeppFailureStart(_ config: SyncConfig, observer: Bool) async -> Date? {
    guard let url = URL(string: config.url + "/api/v1/zepp/status") else { return nil }
    var request = URLRequest(url: url)
    request.timeoutInterval = observer ? 5 : 15
    request.setValue("Bearer " + config.token, forHTTPHeaderField: "Authorization")
    guard let (data, response) = try? await URLSession.shared.data(for: request, delegate: Self.noRedirect),
      (response as? HTTPURLResponse)?.statusCode == 200,
      let body = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      (body["ok"] as? Bool) == false
    else { return nil }
    let formatter = ISO8601DateFormatter()
    let since = (body["since"] as? String).flatMap { formatter.date(from: $0) } ?? Date()
    return Calendar.current.startOfDay(for: since).addingTimeInterval(-6 * 3600)
  }

  private func checkConfig(_ expected: SyncConfig, observer: Bool) throws {
    guard let current = Keychain.load(), current.url == expected.url, current.token == expected.token else {
      throw SyncError("Server changed. Retry sync.")
    }
    if observer && !current.enabled { throw SyncError("Automatic sync is off.") }
  }

  private func fetchPage(_ metric: Metric, anchor: HKQueryAnchor?, from: Date?) async throws -> (added: [HKSample], removed: [HKDeletedObject], next: Data) {
    try await withCheckedThrowingContinuation { continuation in
      let predicate = from.map { HKQuery.predicateForSamples(withStart: $0, end: nil) }
      let query = HKAnchoredObjectQuery(type: metric.type, predicate: predicate, anchor: anchor, limit: Self.limit) {
        _, samples, deleted, next, error in
        guard error == nil, let next,
          let data = try? NSKeyedArchiver.archivedData(withRootObject: next, requiringSecureCoding: true)
        else {
          continuation.resume(throwing: SyncError("Could not read \(metric.rawValue). Unlock iPhone and check Health access."))
          return
        }
        continuation.resume(returning: (samples ?? [], deleted ?? [], data))
      }
      store.execute(query)
    }
  }

  private func upload(_ metric: Metric, samples: [[String: Any]], deleted: [String], config: SyncConfig, observer: Bool) async throws {
    guard let url = URL(string: config.url + "/api/v1/sync") else { throw SyncError("Check your server URL in Settings.") }
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.timeoutInterval = observer ? 10 : 45
    request.setValue("Bearer " + config.token, forHTTPHeaderField: "Authorization")
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = try JSONSerialization.data(withJSONObject: [
      "metric": metric.rawValue,
      "samples": samples,
      "deletedIds": deleted,
      "timeZone": TimeZone.current.identifier,
    ])
    let result: (Data, URLResponse)
    do {
      result = try await URLSession.shared.data(for: request, delegate: Self.noRedirect)
    } catch {
      throw SyncError("Could not reach FitnessBridge. Check your server URL and Wi-Fi.")
    }
    let (data, response) = result
    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
    switch status {
    case 200..<300: break
    case 401, 403: throw SyncError("Check your API token in Settings.")
    case 422: throw SyncError("Check the date and values. One or more entries are invalid.")
    default: throw SyncError("Server error (\(status)). Check the backend.")
    }
    guard let receipt = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      (receipt["upserted"] as? Int) != nil, (receipt["deleted"] as? Int) != nil
    else { throw SyncError("Missing sync receipt. Retry sync.") }
  }

  private func stopObservers() {
    observers.forEach { store.stop($0) }
    observers.removeAll()
  }

  private func anchorKey(_ metric: Metric) -> String { "fitness.anchor." + metric.rawValue }

  private func storedAnchor(_ metric: Metric, url: String) -> Data? {
    guard let saved = defaults.dictionary(forKey: anchorKey(metric)), (saved["url"] as? String) == url,
      let encoded = saved["anchor"] as? String, let data = Data(base64Encoded: encoded),
      (try? unarchive(data)) != nil
    else { return nil }
    return data
  }

  private func unarchive(_ data: Data) throws -> HKQueryAnchor {
    guard let anchor = try NSKeyedUnarchiver.unarchivedObject(ofClass: HKQueryAnchor.self, from: data) else {
      throw SyncError("Invalid sync position. Reset sync.")
    }
    return anchor
  }

  private func recordLastSync(url: String, time: Date) {
    defaults.set(["url": url, "time": Self.iso().string(from: time)], forKey: "fitness.lastSync")
  }

  private func lastSync(url: String) -> String? {
    guard let saved = defaults.dictionary(forKey: "fitness.lastSync"), (saved["url"] as? String) == url else { return nil }
    return saved["time"] as? String
  }

  private static func iso() -> ISO8601DateFormatter {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return formatter
  }
}

public class FitnessHealthAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    UNUserNotificationCenter.current().delegate = WorkoutAlerts.shared
    WorkoutAlerts.shared.registerButtons()
    MainActor.assumeIsolated {
      WorkoutControl.restore()
      FitnessSync.shared.startObservers()
    }
    return true
  }
}
