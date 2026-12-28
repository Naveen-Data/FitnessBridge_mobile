// swiftc ios/Workout.swift workout_check.swift -o /tmp/check && /tmp/check
import Foundation

@main struct Check {
  static func main() {
    let t = Date(timeIntervalSince1970: 0)
    var m = WorkoutMonitor(high: 160, low: 110, start: t)
    var changes: [(Int, WorkoutMonitor.Phase)] = []
    func feed(_ seconds: ClosedRange<Int>, _ bpm: Int) {
      for s in seconds { if let p = m.add(bpm: bpm, at: t.addingTimeInterval(Double(s))) { changes.append((s, p)) } }
    }
    feed(0...9, 165); feed(10...10, 150)   // too short
    feed(11...40, 165)                     // one break alert, at 21
    feed(41...43, 100); feed(60...69, 100) // a dropout restarts the hold
    feed(70...90, 100)                     // one return alert, at 63
    precondition(changes.map { $0.0 } == [21, 63], "\(changes)")
    precondition(changes.map { $0.1 } == [.resting, .working])
    let s = m.summary(at: t.addingTimeInterval(90))
    precondition(s["workSeconds"] as? Int == 48 && s["restSeconds"] as? Int == 42, "\(s)")
    precondition(s["maxBpm"] as? Int == 165 && s["averageBpm"] != nil, "\(s)")
    let periods = s["periods"] as? [[String: Int]]
    precondition(periods == [["work": 21, "rest": 42], ["work": 27, "rest": 0]], "\(s)")
    m.startBreak(at: t.addingTimeInterval(95))
    m.startBreak(at: t.addingTimeInterval(96))  // a second press changes nothing
    changes = []
    feed(97...140, 100)  // already low: the rest still lasts 30 s
    precondition(changes.map { $0.0 } == [128] && changes[0].1 == .working, "\(changes)")
    print("workout ok")
  }
}
