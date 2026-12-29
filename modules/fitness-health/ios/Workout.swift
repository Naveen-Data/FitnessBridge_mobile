import Foundation

/// Work and rest switching from live heart rate. A limit must hold for a few seconds, and each
/// crossing alerts once: the next alert can only come from the opposite limit.
/// Strength is different: heart rate is often low long before the next set begins, so sets start and
/// stop only when asked, and the limits just remind.
struct WorkoutMonitor: Codable {
  enum Phase: String, Codable { case working, resting }
  struct Period: Codable { var work: TimeInterval; var rest: TimeInterval }
  /// The running workout, shared by the app screen and Siri. Main thread only.
  static var current: WorkoutMonitor?
  let activity: String
  var manual: Bool { activity == "strength" }

  let high: Int
  let low: Int
  var breakHold: TimeInterval = 10
  var resumeHold: TimeInterval = 3  // short: the reminder to resume should be prompt
  private(set) var phase = Phase.working
  private(set) var bpm = 0
  private(set) var lastReading: Date?
  private(set) var phaseStart: Date
  private var crossedSince: Date?
  private var reminded = false
  /// Before the first set, when sets are started by hand.
  private var warmUp: TimeInterval = 0
  /// Heart rate is often already low right after a set, so a rest always lasts at least this long.
  var minRest: TimeInterval = 30
  private let startedAt: Date
  private var heartTotal = 0
  private var heartCount = 0
  private var heartMax = 0
  /// Readings (about one a second) per 10 bpm, for the effort score.
  private var heartBuckets: [String: Int] = [:]
  /// One per set: the work, then the rest that followed it.
  private var periods: [Period] = []
  /// The running set, or the last finished one.
  var set: Int { periods.count + (phase == .working ? 1 : 0) }

  init(activity: String, high: Int, low: Int, start: Date) {
    self.activity = activity
    self.high = high
    self.low = low
    phaseStart = start
    startedAt = start
    if manual { phase = .resting }
  }

  /// Returns the phase to tell the wearer about: already switched to, or only suggested for manual sets.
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
    if manual {
      guard !reminded, !periods.isEmpty || phase == .working else { return nil }
      reminded = true
      return phase == .working ? .resting : .working
    }
    switchPhase(at: now)
    return phase
  }

  mutating func startSet(at now: Date) {
    if phase == .resting { switchPhase(at: now) }
  }

  /// The break button: rest now, without waiting for the break limit.
  mutating func startBreak(at now: Date) {
    if phase == .working { switchPhase(at: now) }
  }

  private mutating func switchPhase(at now: Date) {
    if phase == .working { periods.append(Period(work: now.timeIntervalSince(phaseStart), rest: 0)) }
    else if periods.isEmpty { warmUp = now.timeIntervalSince(phaseStart) }
    else { periods[periods.count - 1].rest = now.timeIntervalSince(phaseStart) }
    phase = phase == .working ? .resting : .working
    phaseStart = now
    crossedSince = nil
    reminded = false
  }

  func summary(at now: Date) -> [String: Any] {
    let current = now.timeIntervalSince(phaseStart)
    var all = periods
    var before = warmUp
    if phase == .working { all.append(Period(work: current, rest: 0)) }
    else if all.isEmpty { before = current }
    else { all[all.count - 1].rest = current }
    var result: [String: Any] = [
      "activity": activity, "manual": manual, "phase": phase.rawValue, "bpm": bpm, "phaseSeconds": Int(current),
      "startedAt": startedAt.timeIntervalSince1970,
      "periods": all.map { ["work": Int($0.work), "rest": Int($0.rest)] },
      "workSeconds": Int(all.reduce(0) { $0 + $1.work }),
      "restSeconds": Int(all.reduce(before) { $0 + $1.rest }),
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
