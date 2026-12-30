import AVFoundation
import UserNotifications

final class WorkoutAlerts: NSObject, UNUserNotificationCenterDelegate, AVSpeechSynthesizerDelegate {
  static let shared = WorkoutAlerts()
  private let voice = AVSpeechSynthesizer()

  override init() {
    super.init()
    voice.delegate = self
  }

  // Both answer through the completion handler: the async versions answer off the main thread, and
  // iOS then ends the app, taking the running workout with it.

  // Show and sound the alert while the app is open too.
  func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                              withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
    done(notification.request.content.interruptionLevel == .passive ? [.list] : [.banner, .sound, .list])
  }

  /// The buttons on workout notifications. They work without unlocking the iPhone.
  func registerButtons() {
    UNUserNotificationCenter.current().setNotificationCategories(Set([("startSet", "Start set"), ("stopSet", "Stop set")].map { id, title in
      UNNotificationCategory(identifier: id, actions: [UNNotificationAction(identifier: id, title: title)], intentIdentifiers: [])
    }))
  }

  func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                              withCompletionHandler done: @escaping () -> Void) {
    let action = response.actionIdentifier
    Task { @MainActor in
      if action == "startSet" { WorkoutControl.startSet() }
      if action == "stopSet" { WorkoutControl.startBreak() }
      await WorkoutControl.settled()
      done()
    }
  }

  /// Keeps one quiet notification in the list with the button for the next step.
  func showButton(_ phase: WorkoutMonitor.Phase) {
    let content = UNMutableNotificationContent()
    content.title = phase == .working ? "Set running" : "Ready when you are"
    content.body = phase == .working ? "Press and hold to stop the set." : "Press and hold to start a set."
    content.categoryIdentifier = phase == .working ? "stopSet" : "startSet"
    content.interruptionLevel = .passive
    UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "workout", content: content, trigger: nil))
  }

  func clear() {
    UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ["workout"])
  }

  /// Tells the wearer that the rest is over. iOS keeps the time, so it comes with the iPhone locked or the app asleep.
  func restOver(in seconds: TimeInterval) {
    let content = UNMutableNotificationContent()
    content.title = "Rest over"
    content.body = "Time for your next set."
    content.categoryIdentifier = "startSet"
    content.sound = .default
    let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
    UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "rest", content: content, trigger: trigger))
  }

  func cancelRest() {
    UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ["rest"])
    UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ["rest"])
  }

  func send(_ phase: WorkoutMonitor.Phase, bpm: Int, manual: Bool) {
    let content = UNMutableNotificationContent()
    content.title = phase == .resting ? "Take a break" : manual ? "Ready for your next set" : "Back to your workout"
    content.body = "Heart rate \(bpm) bpm"
    if manual { content.categoryIdentifier = phase == .resting ? "stopSet" : "startSet" }
    // The spoken alert replaces the chime when headphones are on.
    content.sound = speak("\(content.title). Heart rate \(bpm).") ? nil : .default
    UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "workout", content: content, trigger: nil))
  }

  /// A spoken progress cue; silent without headphones.
  func announce(_ text: String) { _ = speak(text) }

  /// Speaks only into headphones such as AirPods, lowering music and pausing podcasts meanwhile.
  private func speak(_ text: String) -> Bool {
    let session = AVAudioSession.sharedInstance()
    let headphones: Set<AVAudioSession.Port> = [.bluetoothA2DP, .bluetoothLE, .bluetoothHFP, .headphones]
    do {
      try session.setCategory(.playback, mode: .voicePrompt, options: [.duckOthers, .interruptSpokenAudioAndMixWithOthers])
      guard session.currentRoute.outputs.contains(where: { headphones.contains($0.portType) }) else { return false }
      try session.setActive(true)
    } catch {
      return false
    }
    voice.speak(AVSpeechUtterance(string: text))
    return true
  }

  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
    // Lets the music return to full volume.
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }
}
