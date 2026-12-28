import Foundation

// Check for Serial.swift. Lives outside ios/ so the pod does not compile it.
@main
struct SerialCheck {
  struct Boom: Error {}

  @MainActor static func main() async throws {
    let serial = Serial()
    var order: [Int] = []
    var started = false
    let first = Task { @MainActor () -> Void in
      _ = try? await serial.run("a") { @MainActor () async throws -> Int in
        started = true
        try await Task.sleep(nanoseconds: 50_000_000)
        order.append(1)
        throw Boom()
      }
    }
    while !started { try? await Task.sleep(nanoseconds: 1_000_000) }
    let second = Task { @MainActor () -> Void in
      _ = try? await serial.run("a") { @MainActor () async throws -> Int in
        order.append(2)
        return 2
      }
    }
    await first.value
    await second.value
    precondition(order == [1, 2], "Serial order was \(order)")
    print("serial ok: \(order)")
  }
}
