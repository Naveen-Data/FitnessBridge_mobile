import ImageIO
import PhotosUI
import UniformTypeIdentifiers
import Vision

/// Apple's own photo chooser. It runs outside the app, which only gets the chosen photos and so needs no permission.
@MainActor
final class PhotoPicker: NSObject, PHPickerViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
  /// Enough to read small print, and well inside the server's limit for one photo.
  private nonisolated static let longestSide = 2400
  private static var open: PhotoPicker?
  private var reply: CheckedContinuation<[PHPickerResult], Never>?

  /// The chosen photos as JPEG data URLs, each with the barcodes seen in it. Empty when cancelled.
  static func pick(limit: Int, over screen: UIViewController) async throws -> [[String: Any]] {
    guard open == nil else { return [] }
    let picker = PhotoPicker()
    open = picker
    defer { open = nil }
    let chosen = await withCheckedContinuation { reply in
      picker.reply = reply
      var options = PHPickerConfiguration()
      options.filter = .images
      options.selection = .ordered
      options.selectionLimit = limit
      let view = PHPickerViewController(configuration: options)
      view.delegate = picker
      screen.present(view, animated: true)
      view.presentationController?.delegate = picker
    }
    var photos: [[String: Any]] = []
    for item in chosen { photos.append(try await read(item.itemProvider)) }
    return photos
  }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    // Only once it is gone can the app show another screen.
    picker.dismiss(animated: true) { self.finish(results) }
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { finish([]) }

  private func finish(_ results: [PHPickerResult]) {
    reply?.resume(returning: results)
    reply = nil
  }

  private nonisolated static func read(_ provider: NSItemProvider) async throws -> [String: Any] {
    let failed = SyncError("That photo could not be opened. Choose another one.")
    let data: Data = try await withCheckedThrowingContinuation { reply in
      _ = provider.loadDataRepresentation(forTypeIdentifier: UTType.image.identifier) { data, _ in
        if let data { reply.resume(returning: data) } else { reply.resume(throwing: failed) }
      }
    }
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: longestSide,
    ]
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
      let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
      let jpeg = UIImage(cgImage: image).jpegData(compressionQuality: 0.6)
    else { throw failed }
    let request = VNDetectBarcodesRequest()
    #if targetEnvironment(simulator)
    request.revision = VNDetectBarcodesRequestRevision1 // the only one that runs there
    #endif
    // A photo without a readable barcode is still a photo.
    try? VNImageRequestHandler(cgImage: image).perform([request])
    let codes = (request.results ?? []).compactMap { code in code.payloadStringValue.map { ["data": $0, "type": code.symbology.rawValue] } }
    return ["image": "data:image/jpeg;base64," + jpeg.base64EncodedString(), "codes": codes]
  }
}
