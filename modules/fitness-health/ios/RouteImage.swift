import MapKit
import UIKit

/// A story-sized picture on Apple Maps: one route with its figures, or many as a heatmap.
enum RouteImage {
  static func make(routes: [[[Double]]], title: String, stats: String) async throws -> URL {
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
    let image = UIGraphicsImageRenderer(size: options.size, format: format).image { _ in
      snapshot.image.draw(at: .zero)
      for points in lines {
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
        for (point, color) in [(coordinates[0], UIColor.systemGreen), (coordinates[coordinates.count - 1], UIColor.systemRed)] {
          let at = snapshot.point(for: point)
          color.setFill()
          UIBezierPath(ovalIn: CGRect(x: at.x - 7, y: at.y - 7, width: 14, height: 14)).fill()
        }
      }
      UIColor.black.withAlphaComponent(0.72).setFill()
      UIBezierPath(roundedRect: CGRect(x: 24, y: 760, width: 492, height: 150), cornerRadius: 20).fill()
      (title as NSString).draw(in: CGRect(x: 48, y: 782, width: 444, height: 34), withAttributes: [.font: UIFont.boldSystemFont(ofSize: 26), .foregroundColor: UIColor.white])
      (stats as NSString).draw(in: CGRect(x: 48, y: 826, width: 444, height: 70), withAttributes: [.font: UIFont.systemFont(ofSize: 22), .foregroundColor: UIColor.white])
    }
    guard let data = image.pngData() else { throw SyncError("Could not create the image.") }
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("route-\(UUID().uuidString).png")
    try data.write(to: url)
    return url
  }
}
