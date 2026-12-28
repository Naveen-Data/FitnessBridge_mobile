import AppIntents
internal import FitnessHealth

struct StartBreakIntent: AppIntent {
  static let title: LocalizedStringResource = "Start break"
  static let description = IntentDescription("Start a rest break in the current workout.")

  @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
    WorkoutControl.startBreak() ? .result(dialog: "Break started.") : .result(dialog: "No workout is running.")
  }
}

enum WorkoutActivity: String, AppEnum {
  case strength, running, cycling, swimming, boxing, hyrox, mma

  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Workout"
  static let caseDisplayRepresentations: [WorkoutActivity: DisplayRepresentation] = [
    .strength: DisplayRepresentation(title: "strength", synonyms: ["strength training", "weights", "gym"]),
    .running: DisplayRepresentation(title: "running", synonyms: ["run"]),
    .cycling: DisplayRepresentation(title: "cycling", synonyms: ["ride"]),
    .swimming: DisplayRepresentation(title: "swimming", synonyms: ["swim"]),
    .boxing: "boxing",
    .hyrox: "HYROX",
    .mma: "MMA",
  ]
}

struct StartWorkoutIntent: AppIntent {
  static let title: LocalizedStringResource = "Start workout"
  static let description = IntentDescription("Start a heart-rate guided workout with your saved limits.")

  @Parameter(title: "Activity") var activity: WorkoutActivity

  @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
    let name = activity.rawValue
    switch await WorkoutControl.startSaved(activity: activity.rawValue) {
    case .started: return .result(dialog: "Starting your \(name) workout.")
    case .alreadyRunning: return .result(dialog: "A workout is already running.")
    case .needsLimits:
      return .result(dialog: "Set up heart rate limits for \(name) first. Open FitnessBridge, choose \(name) under Training, and start it once.")
    case .needsNotifications: return .result(dialog: "Allow notifications for FitnessBridge in iPhone Settings first.")
    }
  }
}

// Makes the phrases work with Siri without any setup. Each must include the app's name.
struct FitnessShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: StartWorkoutIntent(),
      phrases: [
        "Start \(\.$activity) workout in \(.applicationName)",
        "Start \(\.$activity) in \(.applicationName)",
        "Start a workout in \(.applicationName)",
      ],
      shortTitle: "Start workout",
      systemImageName: "figure.run"
    )
    AppShortcut(
      intent: StartBreakIntent(),
      phrases: ["Start break in \(.applicationName)", "\(.applicationName) break"],
      shortTitle: "Start break",
      systemImageName: "pause.circle"
    )
  }
}
