import MapKit
import UIKit

/// A story-sized picture on Apple Maps: one route with its figures, or many as a heatmap.
enum RouteImage {
  /// Zones 1 to 5 begin at 50, 60, 70, 80 and 90% of maximum heart rate; anything lower counts as zone 1.
  private static let zoneColors: [UIColor] = [.systemGray, .systemBlue, .systemGreen, .systemOrange, .systemRed]

  static func make(routes: [[[Double]]], title: String, stats: String, maxHeartRate: Double) async throws -> URL {
    let lines = routes.map { $0.filter { $0.count >= 2 }.map { CLLocationCoordinate2D(latitude: $0[0], longitude: $0[1]) } }.filter { $0.count > 1 }
    let coordinates = lines.flatMap { $0 }
    guard coordinates.count > 1 else { throw SyncError("This workout has no route to draw.") }
    var rect = coordinates.reduce(MKMapRect.null) { $0.union(MKMapRect(origin: MKMapPoint($1), size: MKMapSize(width: 0, height: 0))) }
    // A stadium lap is tiny: keep some surroundings, and room for the text below.
    let margin = max(max(rect.width, rect.height) * 0.3, MKMapPointsPerMeterAtLatitude(coordinates[0].latitude) * 80)
    rect = rect.insetBy(dx: -margin, dy: -margin)
    rect.size.height *= 1.25

    let options = MKMapSnapshotter.Options()
    options.mapRect = rect
    options.size = CGSize(width: 540, height: 960)
    options.scale = 2
    let snapshot = try await MKMapSnapshotter(options: options).start()

    let format = UIGraphicsImageRendererFormat()
    format.scale = 2
    // Points are [latitude, longitude, moving seconds, bpm, climb]; only one recorded route can show zones.
    let samples = routes.count == 1 ? routes[0].filter { $0.count >= 2 } : []
    let zoned = maxHeartRate > 0 && samples.count > 1 && samples.contains { $0.count >= 4 && $0[3] > 0 }
    var zoneSeconds = [Double](repeating: 0, count: 5)
    let image = UIGraphicsImageRenderer(size: options.size, format: format).image { _ in
      snapshot.image.draw(at: .zero)
      if zoned {
        let points = lines[0].map { snapshot.point(for: $0) }
        func segment(_ path: UIBezierPath, width: CGFloat, color: UIColor) {
          path.lineWidth = width
          path.lineJoinStyle = .round
          path.lineCapStyle = .round
          color.setStroke()
          path.stroke()
        }
        // A white edge keeps every colour readable over the map.
        let casing = UIBezierPath()
        casing.move(to: points[0])
        points.dropFirst().forEach { casing.addLine(to: $0) }
        segment(casing, width: 12, color: .white)
        for index in 1..<points.count {
          let sample = samples[index]
          let bpm = sample.count >= 4 ? sample[3] : 0
          let zone = bpm > 0 ? max(0, min(4, Int(bpm / maxHeartRate * 10) - 5)) : 0
          if bpm > 0 { zoneSeconds[zone] += max(0, sample[2] - samples[index - 1][2]) }
          let path = UIBezierPath()
          path.move(to: points[index - 1])
          path.addLine(to: points[index])
          segment(path, width: 8, color: zoneColors[zone])
        }
      }
      for points in zoned ? [] : lines {
        let line = UIBezierPath()
        line.move(to: snapshot.point(for: points[0]))
        points.dropFirst().forEach { line.addLine(to: snapshot.point(for: $0)) }
        line.lineWidth = 6
        line.lineJoinStyle = .round
        line.lineCapStyle = .round
        // Overlapping routes add up to a darker trace.
        UIColor.systemOrange.withAlphaComponent(lines.count > 1 ? 0.45 : 1).setStroke()
        line.stroke()
      }
      if lines.count == 1 {
        // With zone colours on the line, the ends are white (start) and black (finish).
        let ends: [UIColor] = zoned ? [.white, .black] : [.systemGreen, .systemRed]
        for (point, color) in zip([coordinates[0], coordinates[coordinates.count - 1]], ends) {
          let at = snapshot.point(for: point)
          let dot = UIBezierPath(ovalIn: CGRect(x: at.x - 8, y: at.y - 8, width: 16, height: 16))
          color.setFill()
          dot.fill()
          if zoned {
            dot.lineWidth = 3
            (color == .white ? UIColor.black : UIColor.white).setStroke()
            dot.stroke()
          }
        }
      }
      UIColor.black.withAlphaComponent(0.72).setFill()
      let top: CGFloat = zoned ? 712 : 760
      UIBezierPath(roundedRect: CGRect(x: 24, y: top, width: 492, height: 910 - top), cornerRadius: 20).fill()
      (title as NSString).draw(in: CGRect(x: 48, y: top + 22, width: 444, height: 34), withAttributes: [.font: UIFont.boldSystemFont(ofSize: 26), .foregroundColor: UIColor.white])
      (stats as NSString).draw(in: CGRect(x: 48, y: top + 66, width: 444, height: 70), withAttributes: [.font: UIFont.systemFont(ofSize: 22), .foregroundColor: UIColor.white])
      guard zoned else { return }
      for (zone, seconds) in zoneSeconds.enumerated() {
        let x = 48 + CGFloat(zone) * 90
        zoneColors[zone].setFill()
        UIBezierPath(roundedRect: CGRect(x: x, y: 850, width: 76, height: 8), cornerRadius: 4).fill()
        let time = Int(seconds.rounded())
        ("Z\(zone + 1)  \(time / 60):\(String(format: "%02d", time % 60))" as NSString).draw(at: CGPoint(x: x, y: 868), withAttributes: [.font: UIFont.systemFont(ofSize: 16), .foregroundColor: UIColor.white])
      }
    }
    guard let data = image.pngData() else { throw SyncError("Could not create the image.") }
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("route-\(UUID().uuidString).png")
    try data.write(to: url)
    return url
  }
}
