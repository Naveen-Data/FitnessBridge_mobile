import ActivityKit
import Foundation

/// The running strength workout on the Lock Screen and in the Dynamic Island.
@MainActor enum LiveSet {
  private static var last: Task<Void, Never>?

  /// Wait for this before letting iOS suspend the app, or the screen keeps the old state.
  static func settled() async { await last?.value }

  // One after another, so a quick stop and start cannot arrive in the wrong order.
  private static func queue(_ work: @escaping @MainActor () async -> Void) {
    last = Task { [last] in
      await last?.value
      await work()
    }
  }

  private static var shown: Activity<SetAttributes>? {
    Activity<SetAttributes>.activities.first { $0.activityState == .active || $0.activityState == .stale }
  }

  private static func content(_ monitor: WorkoutMonitor) -> ActivityContent<SetAttributes.ContentState> {
    // Out of date after a minute without readings: the view then hides the heart rate.
    ActivityContent(state: .init(working: monitor.phase == .working, since: monitor.phaseStart, set: monitor.set, bpm: monitor.bpm),
                    staleDate: Date().addingTimeInterval(60))
  }

  static func update(_ monitor: WorkoutMonitor) {
    guard let shown else { return }
    let content = content(monitor)
    queue { await shown.update(content) }
  }

  /// False when it cannot be shown: switched off in iPhone Settings, or first asked for in the background.
  static func show(_ monitor: WorkoutMonitor) -> Bool {
    if shown != nil { return true }
    return (try? Activity.request(attributes: SetAttributes(), content: content(monitor))) != nil
  }

  static func end() {
    queue { for activity in Activity<SetAttributes>.activities { await activity.end(nil, dismissalPolicy: .immediate) } }
  }
}
