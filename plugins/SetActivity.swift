import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

/// iOS runs the app's own SetButtonIntent (FitnessShortcuts.swift); this copy only describes the button.
struct SetButtonIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Set button"
  static let isDiscoverable = false
  @Parameter(title: "Start") var start: Bool

  init() {}
  init(start: Bool) { self.start = start }

  func perform() async throws -> some IntentResult { .result() }
}

private extension SetAttributes.ContentState {
  var title: String { working ? "Set \(set)" : set == 0 ? "Ready" : "Rest" }
  var icon: String { working ? "dumbbell.fill" : "pause.fill" }
  var color: Color { working ? .orange : .green }
}

/// Counts up by itself.
private struct Clock: View {
  let since: Date
  var body: some View { Text(timerInterval: since...since.addingTimeInterval(8 * 3600), countsDown: false).monospacedDigit() }
}

private struct SetButton: View {
  let working: Bool
  var body: some View {
    Button(intent: SetButtonIntent(start: !working)) {
      Label(working ? "Stop set" : "Start set", systemImage: working ? "stop.fill" : "play.fill")
        .font(.headline).frame(maxWidth: .infinity, minHeight: 32)
    }
    .buttonStyle(.borderedProminent)
    .tint(working ? .orange : .green)
    .foregroundStyle(.black)
  }
}

private struct HeartRate: View {
  let context: ActivityViewContext<SetAttributes>
  var body: some View {
    if context.state.bpm > 0 && !context.isStale {
      Label("\(context.state.bpm)", systemImage: "heart.fill").font(.headline).foregroundStyle(.red)
        .accessibilityLabel("Heart rate \(context.state.bpm)")
    }
  }
}

private struct Title: View {
  let state: SetAttributes.ContentState
  var body: some View { Label(state.title, systemImage: state.icon).font(.headline).foregroundStyle(state.color) }
}

@main struct SetActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: SetAttributes.self) { context in
      VStack(spacing: 10) {
        HStack {
          Title(state: context.state)
          HeartRate(context: context)
          Spacer()
          Clock(since: context.state.since).font(.system(size: 34, weight: .bold)).multilineTextAlignment(.trailing).frame(maxWidth: 140)
        }
        SetButton(working: context.state.working)
      }
      .padding(16)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) { Title(state: context.state).padding(.leading, 6) }
        DynamicIslandExpandedRegion(.trailing) { HeartRate(context: context).padding(.trailing, 6) }
        DynamicIslandExpandedRegion(.bottom) {
          HStack(spacing: 14) {
            Clock(since: context.state.since).font(.system(size: 32, weight: .bold)).frame(maxWidth: 120)
            SetButton(working: context.state.working)
          }
        }
      } compactLeading: {
        Image(systemName: context.state.icon).foregroundStyle(context.state.color).accessibilityLabel(context.state.title)
      } compactTrailing: {
        Clock(since: context.state.since).multilineTextAlignment(.trailing).frame(maxWidth: 48).foregroundStyle(context.state.color)
      } minimal: {
        Image(systemName: context.state.icon).foregroundStyle(context.state.color).accessibilityLabel(context.state.title)
      }
      .keylineTint(context.state.color)
    }
  }
}
