import Foundation

@MainActor final class Serial {
  private var tails: [String: Task<Void, Never>] = [:]

  func run<T: Sendable>(_ key: String, _ work: @escaping @MainActor () async throws -> T) async throws -> T {
    let previous = tails[key]
    let task = Task { @MainActor in
      await previous?.value
      return try await work()
    }
    tails[key] = Task { _ = try? await task.value }
    return try await task.value
  }
}
