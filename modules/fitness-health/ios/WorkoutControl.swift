import Foundation
import UserNotifications

/// Starts and stops workouts for both the app screen and Siri.
public enum WorkoutControl {
  /// Set by the JavaScript module, to upload readings.
  static var onReading: ((Int, [Double]) -> Void)?

  @MainActor static let strap = HelioBluetooth { bpm, rr in
    // Checked here, not in JavaScript, so alerts keep working with the screen locked.
    if let phase = WorkoutMonitor.current?.add(bpm: bpm, at: Date()) { WorkoutAlerts.shared.send(phase, bpm: bpm) }
    onReading?(bpm, rr)
  }

  @MainActor static let route = RouteRecorder()

  private static func key(_ activity: String) -> String { "fitness.limits." + activity }

  @MainActor static func start(activity: String, high: Int, low: Int, gps: Bool) {
    UserDefaults.standard.set([high, low, gps ? 1 : 0], forKey: key(activity))
    if gps { route.start() }
    var monitor = WorkoutMonitor(high: high, low: low, start: Date())
    monitor.activity = activity
    WorkoutMonitor.current = monitor
    strap.start()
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

  /// False when no workout is running.
  @MainActor public static func startBreak() -> Bool {
    guard WorkoutMonitor.current != nil else { return false }
    WorkoutMonitor.current?.startBreak(at: Date())
    return true
  }
}
