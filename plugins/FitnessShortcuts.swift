import AppIntents
internal import FitnessHealth

struct StartBreakIntent: AppIntent {
  static let title: LocalizedStringResource = "Start break"
  static let description = IntentDescription("Start a rest break in the current workout.")

  @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
    let running = WorkoutControl.startBreak()
    await WorkoutControl.settled()
    return running ? .result(dialog: "Break started.") : .result(dialog: "No workout is running.")
  }
}

struct StartSetIntent: AppIntent {
  static let title: LocalizedStringResource = "Start set"
  static let description = IntentDescription("Start timing the next set in the current workout.")

  @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
    let running = WorkoutControl.startSet()
    await WorkoutControl.settled()
    return running ? .result(dialog: "Set started.") : .result(dialog: "No workout is running.")
  }
}

// One press for both, made for the iPhone's Action button.
struct ToggleSetIntent: AppIntent {
  static let title: LocalizedStringResource = "Start or stop set"
  static let description = IntentDescription("Start the next set, or stop the one that is running.")

  @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
    let started = WorkoutControl.toggleSet()
    await WorkoutControl.settled()
    switch started {
    case true?: return .result(dialog: "Set started.")
    case false?: return .result(dialog: "Set stopped.")
    case nil: return .result(dialog: "No workout is running.")
    }
  }
}

// The button on the Lock Screen and in the Dynamic Island. Says which way, so a second tap on an old view does nothing.
struct SetButtonIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Set button"
  static let isDiscoverable = false
  @Parameter(title: "Start") var start: Bool

  @MainActor func perform() async throws -> some IntentResult {
    if start { WorkoutControl.startSet() } else { WorkoutControl.startBreak() }
    await WorkoutControl.settled()
    return .result()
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

// LiveActivityIntent: iOS lets it put the workout on the Lock Screen without opening the app.
struct StartWorkoutIntent: LiveActivityIntent {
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
      phrases: ["Start break in \(.applicationName)", "\(.applicationName) break", "Stop set in \(.applicationName)"],
      shortTitle: "Start break",
      systemImageName: "pause.circle"
    )
    AppShortcut(
      intent: StartSetIntent(),
      phrases: ["Start set in \(.applicationName)", "Start my set in \(.applicationName)"],
      shortTitle: "Start set",
      systemImageName: "play.circle"
    )
    AppShortcut(
      intent: ToggleSetIntent(),
      phrases: ["Start or stop set in \(.applicationName)", "\(.applicationName) set"],
      shortTitle: "Start or stop set",
      systemImageName: "playpause.circle"
    )
  }
}
