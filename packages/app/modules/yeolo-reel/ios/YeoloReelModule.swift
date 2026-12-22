/**
 * @file YeoloReelModule.swift
 * @description Expo bridge for cancellable local reel encoding, native playback, sharing and add-only Photos save.
 */
import ExpoModulesCore
import AVKit
import Photos

public final class YeoloReelModule: Module {
  private let lock = NSLock()
  private var running = false
  private var canceled = false
  private var directory: URL { FileManager.default.temporaryDirectory.appendingPathComponent("yeolo-reels", isDirectory: true) }

  public func definition() -> ModuleDefinition {
    Name("YeoloReel")
    Events("onProgress")
    Constant("rendererVersion") { 7 }
    Function("cancel") { self.lock.lock(); self.canceled = true; self.lock.unlock() }
    AsyncFunction("generateAsync") { (json: String, jobId: String, promise: Promise) in
      self.lock.lock()
      if self.running { self.lock.unlock(); promise.reject("ERR_REEL_BUSY", "A reel is already being created."); return }
      self.running = true; self.canceled = false; self.lock.unlock()
      DispatchQueue.global(qos: .userInitiated).async {
        defer { self.lock.lock(); self.running = false; self.lock.unlock() }
        do {
          try FileManager.default.createDirectory(at: self.directory, withIntermediateDirectories: true)
          self.cleanExpiredFiles()
          let output = self.directory.appendingPathComponent("\(UUID().uuidString).mp4")
          try ReelRenderer.render(json: json, output: output, canceled: {
            self.lock.lock(); defer { self.lock.unlock() }; return self.canceled
          }, progress: { self.sendEvent("onProgress", ["jobId": jobId, "progress": $0]) })
          promise.resolve(output.absoluteString)
        } catch {
          promise.reject(error is ReelError && (error as? ReelError) == .canceled ? "ERR_REEL_CANCELED" : "ERR_REEL_EXPORT", "Could not create the reel. Please select the photos again.")
        }
      }
    }
    AsyncFunction("deleteAsync") { (uri: String) in try FileManager.default.removeItem(at: self.ownedFile(uri)) }
    AsyncFunction("previewAsync") { (uri: String) in
      let player = AVPlayerViewController(); player.player = AVPlayer(url: try self.ownedFile(uri))
      guard let controller = self.appContext?.utilities?.currentViewController() else { throw ReelError.invalidFile }
      controller.present(player, animated: true) { player.player?.play() }
    }.runOnQueue(.main)
    AsyncFunction("shareAsync") { (uri: String, promise: Promise) in
      do {
        // The share copy remains available while another app imports it; stale copies expire next day.
        let copy = self.directory.appendingPathComponent("share-\(UUID().uuidString).mp4")
        try FileManager.default.copyItem(at: self.ownedFile(uri), to: copy)
        guard let controller = self.appContext?.utilities?.currentViewController() else { throw ReelError.invalidFile }
        let sheet = UIActivityViewController(activityItems: [copy], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = controller.view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: controller.view.bounds.midX, y: controller.view.bounds.midY, width: 1, height: 1)
        sheet.completionWithItemsHandler = { _, _, _, error in
          if let error { promise.reject("ERR_REEL_SHARE", error.localizedDescription) } else { promise.resolve(nil) }
        }
        controller.present(sheet, animated: true)
      } catch { promise.reject("ERR_REEL_SHARE", "Could not share the video.") }
    }.runOnQueue(.main)
    AsyncFunction("saveAsync") { (uri: String, promise: Promise) in
      do {
        let file = self.directory.appendingPathComponent("save-\(UUID().uuidString).mp4")
        try FileManager.default.copyItem(at: self.ownedFile(uri), to: file)
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
          guard status == .authorized || status == .limited else {
            try? FileManager.default.removeItem(at: file)
            promise.reject("ERR_REEL_PERMISSION", "Please allow adding videos to Photos."); return
          }
          PHPhotoLibrary.shared().performChanges({ PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: file) }) { success, error in
            try? FileManager.default.removeItem(at: file)
            if success { promise.resolve(true) } else { promise.reject("ERR_REEL_SAVE", "Could not save the video.") }
          }
        }
      } catch { promise.reject("ERR_REEL_SAVE", "Could not save the video.") }
    }
  }

  private func ownedFile(_ uri: String) throws -> URL {
    guard let url = URL(string: uri), url.isFileURL, url.pathExtension == "mp4",
      url.resolvingSymlinksInPath().deletingLastPathComponent() == directory.resolvingSymlinksInPath(),
      FileManager.default.fileExists(atPath: url.path) else { throw ReelError.invalidFile }
    return url
  }
  private func cleanExpiredFiles() {
    for file in (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: [.contentModificationDateKey])) ?? [] {
      if let date = try? file.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate, date < Date().addingTimeInterval(-86400) {
        try? FileManager.default.removeItem(at: file)
      }
    }
  }
}
