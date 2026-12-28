import CoreLocation

/// GPS track of an outdoor workout. Created and used on the main thread.
final class RouteRecorder: NSObject, CLLocationManagerDelegate {
  private let manager = CLLocationManager()
  private var points: [CLLocation] = []
  private var startedAt = Date()
  private(set) var recording = false
  private(set) var distance = 0.0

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
    startedAt = Date()
    recording = true
    // "Always" lets a Siri-started workout record with the phone locked.
    manager.requestAlwaysAuthorization()
    begin()
  }

  func stop() {
    recording = false
    manager.stopUpdatingLocation()
  }

  /// At most `limit` points as [latitude, longitude], enough to draw the route.
  func route(limit: Int = 300) -> [[Double]] {
    let step = max(1, Int((Double(points.count) / Double(limit)).rounded(.up)))
    return stride(from: 0, to: points.count, by: step).map { index in
      let c = points[index].coordinate
      return [(c.latitude * 1e5).rounded() / 1e5, (c.longitude * 1e5).rounded() / 1e5]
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
      if let last = points.last { distance += location.distance(from: last) }
      points.append(location)
    }
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}
