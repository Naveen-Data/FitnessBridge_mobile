import AVFoundation
import UserNotifications

final class WorkoutAlerts: NSObject, UNUserNotificationCenterDelegate, AVSpeechSynthesizerDelegate {
  static let shared = WorkoutAlerts()
  private let voice = AVSpeechSynthesizer()

  override init() {
    super.init()
    voice.delegate = self
  }

  // Show and sound the alert while the app is open too.
  func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
    [.banner, .sound]
  }

  func send(_ phase: WorkoutMonitor.Phase, bpm: Int) {
    let content = UNMutableNotificationContent()
    content.title = phase == .resting ? "Take a break" : "Back to your workout"
    content.body = "Heart rate \(bpm) bpm"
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
