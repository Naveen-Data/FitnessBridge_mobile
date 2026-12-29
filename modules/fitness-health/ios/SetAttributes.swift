import ActivityKit
import Foundation

/// What the Lock Screen and Dynamic Island show. plugins/live-activity.js copies this file into the
/// extension that draws them: iOS matches the two by the type's name.
struct SetAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var working: Bool
    /// When this set or rest began. iOS counts up from here by itself.
    var since: Date
    /// The running set, or the last finished one. 0 before the first.
    var set: Int
    var bpm: Int
  }
}
