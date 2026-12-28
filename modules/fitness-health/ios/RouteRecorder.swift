import CoreLocation
import CoreMotion

/// GPS track of an outdoor workout. Created and used on the main thread.
final class RouteRecorder: NSObject, CLLocationManagerDelegate {
  private let manager = CLLocationManager()
  private var points: [(location: CLLocation, moving: Double, bpm: Int, climb: Double)] = []
  private(set) var movingSeconds = 0.0
  private var kmStartedAt = 0.0
  private var nextKm = 1
  private var startedAt = Date()
  private(set) var recording = false
  private(set) var distance = 0.0
  private(set) var maxSpeed = 0.0  // metres per second
  // The barometer is far steadier than GPS altitude.
  private let altimeter = CMAltimeter()
  private var lastAltitude: Double?
  private(set) var climb: Double?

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

  func start() {
    points = []
    distance = 0
    movingSeconds = 0
    kmStartedAt = 0
    nextKm = 1
    maxSpeed = 0
    climb = nil
    lastAltitude = nil
    if CMAltimeter.isRelativeAltitudeAvailable() {
      altimeter.startRelativeAltitudeUpdates(to: .main) { [weak self] data, _ in
        guard let self, let altitude = data?.relativeAltitude.doubleValue else { return }
        self.climb = self.climb ?? 0
        guard let last = self.lastAltitude else { self.lastAltitude = altitude; return }
        // Count steps of a metre or more, so sensor noise does not add up.
        if abs(altitude - last) >= 1 {
          if altitude > last { self.climb! += altitude - last }
          self.lastAltitude = altitude
        }
      }
    }
    startedAt = Date()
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
    let step = max(1, Int((Double(points.count) / Double(limit)).rounded(.up)))
    var picked = Array(stride(from: 0, to: points.count, by: step))
    if let last = points.indices.last, picked.last != last { picked[picked.count - 1] = last }
    return picked.map { index in
      let point = points[index]
      let c = point.location.coordinate
      return [(c.latitude * 1e5).rounded() / 1e5, (c.longitude * 1e5).rounded() / 1e5, point.moving.rounded(), Double(point.bpm), point.climb.rounded()]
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
    for location in locations where location.horizontalAccuracy >= 0 && location.horizontalAccuracy <= 20 && location.timestamp >= startedAt {
      if let last = points.last {
        let gap = location.timestamp.timeIntervalSince(last.location.timestamp)
        let moved = location.distance(from: last.location)
        // Auto-pause: below a slow walk you are standing, so neither time nor distance counts.
        if gap > 0, moved / gap >= 0.5 {
          movingSeconds += gap
          distance += moved
        }
      }
      points.append((location, movingSeconds, MainActor.assumeIsolated { WorkoutMonitor.current?.bpm ?? 0 }, climb ?? 0))
      maxSpeed = max(maxSpeed, location.speed)
      if distance >= Double(nextKm) * 1000 {
        let split = Int(movingSeconds - kmStartedAt)
        WorkoutAlerts.shared.announce("\(nextKm) kilometre\(nextKm == 1 ? "" : "s"). Last kilometre \(split / 60) minutes \(split % 60) seconds.")
        kmStartedAt = movingSeconds
        nextKm += 1
      }
    }
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}
