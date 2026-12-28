import AppIntents
internal import FitnessHealth

struct StartBreakIntent: AppIntent {
  static let title: LocalizedStringResource = "Start break"
  static let description = IntentDescription("Start a rest break in the current workout.")

  @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
    WorkoutControl.startBreak() ? .result(dialog: "Break started.") : .result(dialog: "No workout is running.")
  }
}

// Makes the phrases work with Siri without any setup. Each must include the app's name.
struct FitnessShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: StartBreakIntent(),
      phrases: ["Start break in \(.applicationName)", "\(.applicationName) break"],
      shortTitle: "Start break",
      systemImageName: "pause.circle"
    )
  }
}
