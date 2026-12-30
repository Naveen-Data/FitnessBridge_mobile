import Foundation
import UserNotifications

/// Starts and stops workouts for both the app screen and Siri.
public enum WorkoutControl {
  /// Set by the JavaScript module, to upload readings.
  static var onReading: ((Int, [Double]) -> Void)?

  @MainActor static let strap = HelioBluetooth { bpm, rr in
    // Checked here, not in JavaScript, so alerts keep working with the screen locked.
    if let phase = WorkoutMonitor.current?.add(bpm: bpm, at: Date()) {
      WorkoutAlerts.shared.send(phase, bpm: bpm, manual: WorkoutMonitor.current?.manual == true)
    }
    save(every: 10)
    onReading?(bpm, rr)
  }

  @MainActor static let route = RouteRecorder()

  /// Planned seconds of rest after a set; 0 for no alert.
  @MainActor private static var restGoal: TimeInterval = 0
  @MainActor static func setRest(_ seconds: Int) {
    restGoal = TimeInterval(seconds)
    timeRest()
  }
  /// Runs on every start and stop of a set, so the Lock Screen buttons count too.
  @MainActor private static func timeRest() {
    WorkoutAlerts.shared.cancelRest()
    guard restGoal > 0, let monitor = WorkoutMonitor.current, monitor.manual, monitor.phase == .resting, monitor.set > 0 else { return }
    let left = monitor.phaseStart.addingTimeInterval(restGoal).timeIntervalSinceNow
    if left >= 1 { WorkoutAlerts.shared.restOver(in: left) }
  }

  private struct Saved: Codable { let at: Date; let monitor: WorkoutMonitor; let track: RouteRecorder.Track? }
  private static let file = URL.applicationSupportDirectory.appending(path: "running-workout.json")
  @MainActor private static var savedAt = Date.distantPast

  /// Keeps a copy of the running workout, so a crash or iOS closing the app does not lose it. Removes it when none runs.
  // ponytail: rewrites the whole track each time; append to a log if runs of many hours get slow.
  @MainActor static func save(every seconds: TimeInterval = 0) {
    guard let monitor = WorkoutMonitor.current else {
      try? FileManager.default.removeItem(at: file)
      LiveSet.end()
      restGoal = 0
      timeRest()
      return
    }
    guard Date().timeIntervalSince(savedAt) >= seconds else { return }
    savedAt = Date()
    if monitor.manual { LiveSet.update(monitor) }
    guard let data = try? JSONEncoder().encode(Saved(at: savedAt, monitor: monitor, track: route.recording ? route.track : nil)) else { return }
    try? FileManager.default.createDirectory(at: .applicationSupportDirectory, withIntermediateDirectories: true)
    try? data.write(to: file, options: .atomic)
  }

  /// Carries on with a workout the app was closed in the middle of. One left for hours was simply never ended.
  @MainActor static func restore() {
    guard WorkoutMonitor.current == nil else { return }
    guard let data = try? Data(contentsOf: file), let saved = try? JSONDecoder().decode(Saved.self, from: data),
          Date().timeIntervalSince(saved.at) < 4 * 3600 else { return save() }
    WorkoutMonitor.current = saved.monitor
    if let track = saved.track { route.start(from: track) }
    strap.start()
    changed()
  }

  private static func key(_ activity: String) -> String { "fitness.limits." + activity }

  @MainActor static func start(activity: String, high: Int, low: Int, gps: Bool) {
    UserDefaults.standard.set([high, low, gps ? 1 : 0], forKey: key(activity))
    if gps { route.start() }
    WorkoutMonitor.current = WorkoutMonitor(activity: activity, high: high, low: low, start: Date())
    strap.start()
    changed()
  }

  public enum Outcome { case started, alreadyRunning, needsLimits, needsNotifications }

  /// Siri uses the limits this activity was last started with.
  @MainActor public static func startSaved(activity: String) async -> Outcome {
    if WorkoutMonitor.current != nil { return .alreadyRunning }
    guard let limits = UserDefaults.standard.array(forKey: key(activity)) as? [Int], limits.count >= 2 else { return .needsLimits }
    let settings = await UNUserNotificationCenter.current().notificationSettings()
    guard settings.authorizationStatus == .authorized else { return .needsNotifications }
    start(activity: activity, high: limits[0], low: limits[1], gps: limits.count > 2 && limits[2] == 1)
    return .started
  }

  /// For buttons outside the app: waits until the screen shows the change.
  @MainActor public static func settled() async { await LiveSet.settled() }

  /// False when no workout is running.
  @MainActor @discardableResult public static func startBreak() -> Bool {
    guard WorkoutMonitor.current != nil else { return false }
    WorkoutMonitor.current?.startBreak(at: Date())
    changed()
    return true
  }

  @MainActor @discardableResult public static func startSet() -> Bool {
    guard WorkoutMonitor.current != nil else { return false }
    WorkoutMonitor.current?.startSet(at: Date())
    changed()
    return true
  }

  /// One button for both. True when a set now runs, nil when no workout does.
  @MainActor public static func toggleSet() -> Bool? {
    guard let phase = WorkoutMonitor.current?.phase else { return nil }
    if phase == .working { startBreak() } else { startSet() }
    return phase == .resting
  }

  @MainActor private static func changed() {
    save()
    timeRest()
    showButton()
  }

  /// The Live Activity has the button; a notification stands in where it cannot be shown.
  @MainActor private static func showButton() {
    guard let monitor = WorkoutMonitor.current, monitor.manual else { return }
    if LiveSet.show(monitor) { WorkoutAlerts.shared.clear() } else { WorkoutAlerts.shared.showButton(monitor.phase) }
  }
}
