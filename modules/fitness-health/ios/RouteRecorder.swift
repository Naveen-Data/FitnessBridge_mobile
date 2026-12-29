import CoreLocation
import CoreMotion

/// GPS track of an outdoor workout. Created and used on the main thread.
final class RouteRecorder: NSObject, CLLocationManagerDelegate {
  struct Point: Codable { let latitude, longitude: Double; let time: Date; let moving: Double; let bpm: Int; let climb: Double }
  /// Everything recorded so far, kept together so that it can be saved.
  struct Track: Codable {
    var points: [Point] = []
    var movingSeconds = 0.0
    var kmStartedAt = 0.0
    var nextKm = 1
    var startedAt = Date()
    var distance = 0.0
    var maxSpeed = 0.0  // metres per second
    var climb: Double?
  }
  private let manager = CLLocationManager()
  private(set) var track = Track()
  private(set) var recording = false
  var movingSeconds: Double { track.movingSeconds }
  var distance: Double { track.distance }
  var maxSpeed: Double { track.maxSpeed }
  var climb: Double? { track.climb }
  // The barometer is far steadier than GPS altitude.
  private let altimeter = CMAltimeter()
  private var lastAltitude: Double?

  var problem: String? {
    switch manager.authorizationStatus {
    case .denied, .restricted: return "Allow location for FitnessBridge in iPhone Settings to record the route."
    default: return nil
    }
  }

  override init() {
    super.init()
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyBest
    manager.activityType = .fitness
    manager.distanceFilter = 3
    manager.pausesLocationUpdatesAutomatically = false
  }

  /// Give a saved track to carry on with it.
  func start(from saved: Track = Track()) {
    track = saved
    lastAltitude = nil
    if CMAltimeter.isRelativeAltitudeAvailable() {
      altimeter.startRelativeAltitudeUpdates(to: .main) { [weak self] data, _ in
        guard let self, let altitude = data?.relativeAltitude.doubleValue else { return }
        self.track.climb = self.track.climb ?? 0
        guard let last = self.lastAltitude else { self.lastAltitude = altitude; return }
        // Count steps of a metre or more, so sensor noise does not add up.
        if abs(altitude - last) >= 1 {
          if altitude > last { self.track.climb! += altitude - last }
          self.lastAltitude = altitude
        }
      }
    }
    recording = true
    // "Always" lets a Siri-started workout record with the phone locked.
    manager.requestAlwaysAuthorization()
    begin()
  }

  func stop() {
    recording = false
    manager.stopUpdatingLocation()
    altimeter.stopRelativeAltitudeUpdates()
  }

  /// At most `limit` points as [latitude, longitude, moving seconds, bpm, metres climbed].
  func route(limit: Int = 300) -> [[Double]] {
    let points = track.points
    let step = max(1, Int((Double(points.count) / Double(limit)).rounded(.up)))
    var picked = Array(stride(from: 0, to: points.count, by: step))
    if let last = points.indices.last, picked.last != last { picked[picked.count - 1] = last }
    return picked.map { index in
      let point = points[index]
      return [(point.latitude * 1e5).rounded() / 1e5, (point.longitude * 1e5).rounded() / 1e5, point.moving.rounded(), Double(point.bpm), point.climb.rounded()]
    }
  }

  private func begin() {
    guard recording, [.authorizedAlways, .authorizedWhenInUse].contains(manager.authorizationStatus) else { return }
    manager.allowsBackgroundLocationUpdates = true
    manager.showsBackgroundLocationIndicator = true
    manager.startUpdatingLocation()
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) { begin() }

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    // Drop vague fixes and ones cached from before the workout: they invent distance.
    for location in locations where location.horizontalAccuracy >= 0 && location.horizontalAccuracy <= 20 && location.timestamp >= track.startedAt {
      if let last = track.points.last {
        let gap = location.timestamp.timeIntervalSince(last.time)
        let moved = location.distance(from: CLLocation(latitude: last.latitude, longitude: last.longitude))
        // Auto-pause: below a slow walk you are standing, so neither time nor distance counts.
        if gap > 0, moved / gap >= 0.5 {
          track.movingSeconds += gap
          track.distance += moved
        }
      }
      track.points.append(Point(
        latitude: location.coordinate.latitude, longitude: location.coordinate.longitude, time: location.timestamp,
        moving: movingSeconds, bpm: MainActor.assumeIsolated { WorkoutMonitor.current?.bpm ?? 0 }, climb: climb ?? 0))
      track.maxSpeed = max(maxSpeed, location.speed)
      if distance >= Double(track.nextKm) * 1000 {
        let split = Int(movingSeconds - track.kmStartedAt)
        WorkoutAlerts.shared.announce("\(track.nextKm) kilometre\(track.nextKm == 1 ? "" : "s"). Last kilometre \(split / 60) minutes \(split % 60) seconds.")
        track.kmStartedAt = movingSeconds
        track.nextKm += 1
      }
    }
    MainActor.assumeIsolated { WorkoutControl.save(every: 10) }
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}
