import Foundation
import HealthKit
import SwiftUI
import WatchConnectivity

// Contrato exacto de WatchSessionSnapshot (src/types/contracts.ts)
struct WatchSetLog: Codable, Identifiable {
  let id: String
  let ex_id: String
  let set_idx: Int
  let kg: Double
  let reps: Int
  let rir: Int
  let pain: Int
  let tech: Int
  let hr_avg: Int?
  let hr_peak: Int?
  let source: String?
  let done_at: String
}

struct WatchSubstitute: Codable, Identifiable {
  let id: String
  let name: String
}

struct WatchExerciseCard: Codable, Identifiable {
  var id: String { ex_id }
  let ex_id: String
  let original_ex_id: String
  let name: String
  let step_kg: Double
  let target_sets: Int
  let target_reps: Int
  let target_kg: Double
  let target_rir: Int
  let rest_s: Int
  let reason_simple: String
  let tempo_hint: String?
  let prev_label: String?
  let substitutes: [WatchSubstitute]
  var done: [WatchSetLog]
}

struct WatchWarmup: Codable {
  var state: String? // "done" | "skipped"
}

struct WatchSessionSnapshot: Codable {
  let rev: Int
  let date: String
  let day_key: String
  let day_label: String
  let run_id: String
  let daily_mode: String
  var warmup: WatchWarmup
  var exercises: [WatchExerciseCard]
}

@MainActor
final class GymWatchStore: NSObject, ObservableObject, WCSessionDelegate {
  @Published var snapshot: WatchSessionSnapshot?
  @Published var liveBpm: Int = 0
  @Published var restRemaining: Int = 0
  private var hrWindow: [Int] = []
  private var restTimer: Timer?
  private let healthStore = HKHealthStore()
  private var workoutSession: HKWorkoutSession?

  override init() {
    super.init()
    if WCSession.isSupported() {
      WCSession.default.delegate = self
      WCSession.default.activate()
    }
  }

  /// Fusión NO destructiva: nunca borra series locales al recibir rev+1 desde la web.
  func mergeIncoming(_ incoming: WatchSessionSnapshot) {
    guard let local = snapshot,
          local.date == incoming.date,
          local.day_key == incoming.day_key,
          local.run_id == incoming.run_id else {
      snapshot = incoming
      return
    }
    if incoming.rev < local.rev { return }

    var merged = incoming
    for i in merged.exercises.indices {
      let exId = merged.exercises[i].ex_id
      let localDone = local.exercises.first(where: { $0.ex_id == exId })?.done ?? []
      var byId = Dictionary(uniqueKeysWithValues: localDone.map { ($0.id, $0) })
      for s in merged.exercises[i].done { byId[s.id] = s }
      merged.exercises[i].done = byId.values.sorted { $0.set_idx < $1.set_idx }
    }
    if merged.warmup.state == nil { merged.warmup = local.warmup }
    snapshot = merged
  }

  func sendWatchEvent(_ event: [String: Any]) {
    let payload: [String: Any] = ["events": [event]]
    if WCSession.default.isReachable {
      WCSession.default.sendMessage(payload, replyHandler: nil, errorHandler: { _ in
        WCSession.default.transferUserInfo(payload)
      })
    } else {
      WCSession.default.transferUserInfo(payload)
    }
  }

  func logSet(exIdx: Int, kg: Double, reps: Int) {
    guard var snap = snapshot, exIdx < snap.exercises.count else { return }
    let ex = snap.exercises[exIdx]
    let avgHr = hrWindow.isEmpty ? nil : hrWindow.reduce(0, +) / hrWindow.count
    let peakHr = hrWindow.max()
    hrWindow.removeAll()

    let setId = UUID().uuidString.lowercased()
    let iso = ISO8601DateFormatter().string(from: Date())
    let newSet = WatchSetLog(
      id: setId,
      ex_id: ex.ex_id,
      set_idx: ex.done.count + 1,
      kg: kg,
      reps: reps,
      rir: ex.target_rir,
      pain: 0,
      tech: 4,
      hr_avg: avgHr,
      hr_peak: peakHr,
      source: "watch",
      done_at: iso
    )
    snap.exercises[exIdx].done.append(newSet)
    snapshot = snap
    startRest(seconds: ex.rest_s)

    var setDict: [String: Any] = [
      "id": setId, "ex_id": ex.ex_id, "set_idx": newSet.set_idx,
      "kg": kg, "reps": reps, "rir": ex.target_rir, "pain": 0, "tech": 4,
      "effort_reported": false, "source": "watch", "done_at": iso
    ]
    if let avgHr { setDict["hr_avg"] = avgHr }
    if let peakHr { setDict["hr_peak"] = peakHr }
    sendWatchEvent(["type": "set", "date": snap.date, "day_key": snap.day_key, "run_id": snap.run_id, "set": setDict])
  }

  func startRest(seconds: Int) {
    restTimer?.invalidate()
    restRemaining = seconds
    restTimer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
      Task { @MainActor in
        guard let self else { return }
        if self.restRemaining > 1 {
          self.restRemaining -= 1
        } else {
          self.restRemaining = 0
          self.restTimer?.invalidate()
          WKInterfaceDevice.current().play(.notification)
        }
      }
    }
  }

  nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {}

  nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    if let raw = try? JSONSerialization.data(withJSONObject: applicationContext),
       let snap = try? JSONDecoder().decode(WatchSessionSnapshot.self, from: raw) {
      Task { @MainActor in self.mergeIncoming(snap) }
    }
  }
}

struct GYMWatchView: View {
  @StateObject private var store = GymWatchStore()
  @State private var index = 0
  @State private var crownKg: Double = 40
  @State private var reps: Int = 10

  var body: some View {
    if let snap = store.snapshot, !snap.exercises.isEmpty {
      let safeIdx = min(index, snap.exercises.count - 1)
      let card = snap.exercises[safeIdx]
      ScrollView {
        VStack(alignment: .leading, spacing: 8) {
          HStack {
            Text("\(safeIdx + 1)/\(snap.exercises.count)")
              .font(.caption2).foregroundStyle(.secondary)
            Spacer()
            if store.liveBpm > 0 {
              Label("\(store.liveBpm)", systemImage: "heart.fill")
                .font(.caption2).foregroundStyle(.pink)
            }
          }
          Text(card.name).font(.headline).lineLimit(2)
          Text(card.reason_simple).font(.caption2).foregroundStyle(.mint)
          if let tempo = card.tempo_hint {
            Text(tempo).font(.caption2).foregroundStyle(.secondary)
          }
          HStack {
            Stepper("\(Int(crownKg)) kg", value: $crownKg, in: 0...400, step: max(0.5, card.step_kg))
            Stepper("\(reps) r", value: $reps, in: 1...60)
          }
          .focusable()
          .digitalCrownRotation($crownKg, from: 0, through: 400, by: max(0.5, card.step_kg))

          Button("✓ Serie \(card.done.count + 1)/\(card.target_sets)") {
            WKInterfaceDevice.current().play(.success)
            store.logSet(exIdx: safeIdx, kg: crownKg, reps: reps)
          }
          .buttonStyle(.borderedProminent).tint(.mint)

          if store.restRemaining > 0 {
            HStack {
              Text("Descanso \(store.restRemaining)s").font(.caption2.monospacedDigit())
              Spacer()
              Button("+15s") { store.restRemaining += 15 }.font(.caption2)
            }
          }
        }
        .padding(.horizontal, 4)
      }
      .onAppear {
        crownKg = card.done.last?.kg ?? card.target_kg
        reps = card.target_reps
      }
    } else {
      Text("Abre Hoy en el celular para sincronizar tu rutina.")
        .font(.footnote).multilineTextAlignment(.center).padding()
    }
  }
}
