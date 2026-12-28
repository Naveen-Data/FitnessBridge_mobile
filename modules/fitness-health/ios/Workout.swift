import Foundation

/// Work and rest switching from live heart rate. A limit must hold for a few seconds, and each
/// crossing alerts once: the next alert can only come from the opposite limit.
struct WorkoutMonitor {
  enum Phase: String { case working, resting }
  /// The running workout, shared by the app screen and Siri. Main thread only.
  static var current: WorkoutMonitor?
  var activity = "strength"

  let high: Int
  let low: Int
  var breakHold: TimeInterval = 10
  var resumeHold: TimeInterval = 3  // short: the reminder to resume should be prompt
  private(set) var phase = Phase.working
  private(set) var bpm = 0
  private(set) var lastReading: Date?
  private var phaseStart: Date
  private var crossedSince: Date?
  /// Heart rate is often already low right after a set, so a rest always lasts at least this long.
  var minRest: TimeInterval = 30
  private let startedAt: Date
  private var heartTotal = 0
  private var heartCount = 0
  private var heartMax = 0
  /// Readings (about one a second) per 10 bpm, for the effort score.
  private var heartBuckets: [String: Int] = [:]
  /// One per set: the work, then the rest that followed it.
  private var periods: [(work: TimeInterval, rest: TimeInterval)] = []

  init(high: Int, low: Int, start: Date) {
    self.high = high
    self.low = low
    phaseStart = start
    startedAt = start
  }

  /// Returns the new phase when this reading switches it.
  mutating func add(bpm: Int, at now: Date) -> Phase? {
    // A dropout proves nothing about the time in between.
    if let lastReading, now.timeIntervalSince(lastReading) > 5 { crossedSince = nil }
    lastReading = now
    self.bpm = bpm
    heartTotal += bpm
    heartCount += 1
    heartMax = max(heartMax, bpm)
    heartBuckets[String(bpm / 10 * 10), default: 0] += 1
    guard phase == .working ? bpm >= high : bpm <= low && now.timeIntervalSince(phaseStart) >= minRest else {
      crossedSince = nil
      return nil
    }
    let since = crossedSince ?? now
    crossedSince = since
    guard now.timeIntervalSince(since) >= (phase == .working ? breakHold : resumeHold) else { return nil }
    switchPhase(at: now)
    return phase
  }

  /// The break button: rest now, without waiting for the break limit.
  mutating func startBreak(at now: Date) {
    if phase == .working { switchPhase(at: now) }
  }

  private mutating func switchPhase(at now: Date) {
    if phase == .working { periods.append((now.timeIntervalSince(phaseStart), 0)) }
    else { periods[periods.count - 1].rest = now.timeIntervalSince(phaseStart) }
    phase = phase == .working ? .resting : .working
    phaseStart = now
    crossedSince = nil
  }

  func summary(at now: Date) -> [String: Any] {
    let current = now.timeIntervalSince(phaseStart)
    var all = periods
    if phase == .working { all.append((current, 0)) } else { all[all.count - 1].rest = current }
    var result: [String: Any] = [
      "activity": activity, "phase": phase.rawValue, "bpm": bpm, "phaseSeconds": Int(current),
      "startedAt": startedAt.timeIntervalSince1970,
      "periods": all.map { ["work": Int($0.work), "rest": Int($0.rest)] },
      "workSeconds": Int(all.reduce(0) { $0 + $1.work }),
      "restSeconds": Int(all.reduce(0) { $0 + $1.rest }),
    ]
    if heartCount > 0 {
      result["averageBpm"] = Int((Double(heartTotal) / Double(heartCount)).rounded())
      result["maxBpm"] = heartMax
      result["heartBuckets"] = heartBuckets
    }
    if let lastReading { result["signalAge"] = Int(now.timeIntervalSince(lastReading)) }
    return result
  }
}
