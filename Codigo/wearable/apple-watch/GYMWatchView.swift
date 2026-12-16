import WatchKit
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
  let rir: Double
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
  let target_rir: Double
  let rest_s: Int
  let reason_simple: String
  let tempo_hint: String?
  let prev_label: String?
  let substitutes: [WatchSubstitute]
  var done: [WatchSetLog]
}

struct WatchSessionSnapshot: Codable {
    let session_id, date, day_key, run_id, updated_at: String
    let rev: Int
    let closed, editable: Bool
    let rest_until: Double?
    let deleted_ids: [String]?
    let exercises: [WatchExerciseCard]
}

private struct Event: Codable {
    let type = "set"
    let confirmed = true
    let session_id, device_id, event_id, recorded_at, date, day_key, run_id: String
    let set: WatchSetLog
}

@MainActor
final class GymWatchStore: NSObject, ObservableObject, WCSessionDelegate {
    @Published private(set) var snapshot: WatchSessionSnapshot?
    @Published private var pending: [Event] = []
    @Published var status = ""
    @Published var bpm: Int?
    @Published var deadline = Date.distantPast
    private let defaults = UserDefaults.standard
    private let health = HKHealthStore()
    private var query: HKQuery?
    private var samples: [(Date,Int)] = []
    private var device = ""
    private let iso = ISO8601DateFormatter()
    private var lastPush = Date.distantPast
    private var running = false

    override init() {
        super.init()
        device = defaults.string(forKey:"device") ?? UUID().uuidString
        defaults.set(device,forKey:"device")
        if let data = defaults.data(forKey:"pending") {
            pending = (try? JSONDecoder().decode([Event].self,from:data)) ?? []
        }
        if let data = defaults.data(forKey:"snapshot") {
            snapshot = try? JSONDecoder().decode(WatchSessionSnapshot.self,from:data)
        }
        if let stored = defaults.object(forKey:"until") as? Date { deadline = stored }
        if WCSession.isSupported() {
            WCSession.default.delegate = self
            WCSession.default.activate()
        }
    }

    private var active: [Event] { pending.filter { $0.session_id == snapshot?.session_id } }
    func done(_ card: WatchExerciseCard) -> Int {
        let extra = active.filter { e in
            e.set.ex_id == card.ex_id && !(snapshot?.deleted_ids ?? []).contains(e.set.id)
              && !card.done.contains(where: { $0.set_idx == e.set.set_idx })
        }
        return card.done.count + extra.count
    }
    func log(_ card: WatchExerciseCard, _ kg: Double, _ reps: Int) {
        guard let s = snapshot, s.editable, !s.closed, done(card) < card.target_sets,
              kg >= 0, kg <= 1000, (1...100).contains(reps) else { return }
        let id = UUID().uuidString, now = Date(), time = iso.string(from:now)
        let hr = samples.filter { now.timeIntervalSince($0.0) < 45 }.map { $0.1 }
        let reliable = hr.count >= 3 && now.timeIntervalSince(samples.last?.0 ?? .distantPast) < 10
        let set = WatchSetLog(id:id,ex_id:card.ex_id,set_idx:done(card)+1,kg:kg,reps:reps,
            rir:card.target_rir.rounded(),pain:0,tech:4,hr_avg:reliable ? hr.reduce(0,+)/hr.count : nil,
            hr_peak:reliable ? hr.max() : nil,source:"watch",done_at:time)
        let e = Event(session_id:s.session_id,device_id:device,event_id:id,recorded_at:time,
                      date:s.date,day_key:s.day_key,run_id:s.run_id,set:set)
        pending.append(e)
        defaults.set(try? JSONEncoder().encode(pending),forKey:"pending")
        samples.removeAll()
        setDeadline(done(card) < card.target_sets ? now.addingTimeInterval(Double(card.rest_s)) : .distantPast)
        status = "Pendiente"
        WKInterfaceDevice.current().play(.click)
        push()
    }
    private func setDeadline(_ time:Date) {
        deadline = time
        running = time > Date()
        defaults.set(time,forKey:"until")
    }
    func tick() {
        if running && deadline <= Date() { running = false; deadline = .distantPast; WKInterfaceDevice.current().play(.notification) }
        if Date().timeIntervalSince(samples.last?.0 ?? .distantPast) > 10 { bpm = nil }
        if !active.isEmpty && Date().timeIntervalSince(lastPush) >= 15 { push() }
    }
    private func push() {
        let link = WCSession.default
        guard link.activationState == .activated, !active.isEmpty,
              let data = try? JSONEncoder().encode(Array(active.prefix(50))),
              let json = String(data:data,encoding:.utf8) else { return }
        lastPush = Date()
        if link.isReachable { link.sendMessage(["events":json],replyHandler:nil) }
        else { try? link.updateApplicationContext(["events":json]) }
    }
    private func receive(_ json:String, isReceipt:Bool) {
        let data = Data(json.utf8)
        if isReceipt {
            guard let obj = try? JSONSerialization.jsonObject(with:data) as? [String:Any],
                  let receipt = obj["receipt"] as? [String:Any],
                  receipt["device_id"] as? String == device,
                  let id = receipt["event_id"] as? String,
                  let index = pending.firstIndex(where: { $0.event_id == id && $0.session_id == receipt["session_id"] as? String })
                  else { return }
            let ok = receipt["ok"] as? Bool == true
            // La copia local cuenta hasta ver la serie en la instantánea del servidor.
            if !ok {
                pending.remove(at:index)
                defaults.set(try? JSONEncoder().encode(pending),forKey:"pending")
            }
            status = ok ? "Guardado" : "Revisa Hoy"
            WKInterfaceDevice.current().play(ok ? .success : .failure)
            return
        }
        guard let next = try? JSONDecoder().decode(WatchSessionSnapshot.self,from:data) else { return }
        if let old = snapshot {
            if old.session_id == next.session_id && old.rev > next.rev { return }
            if old.updated_at > next.updated_at && (old.session_id != next.session_id || old.rev == next.rev) { return }
        }
        snapshot = next
        defaults.set(data,forKey:"snapshot")
        let ids = Set(next.exercises.flatMap { $0.done.map { $0.id } } + (next.deleted_ids ?? []))
        pending.removeAll { $0.session_id == next.session_id && ids.contains($0.set.id) }
        defaults.set(try? JSONEncoder().encode(pending),forKey:"pending")
        if active.isEmpty || next.closed { setDeadline(Date(timeIntervalSince1970:(next.rest_until ?? 0)/1000)) }
        if next.closed { stopHeart() }
        status = active.isEmpty ? "Al día" : "Pendiente"
        push()
    }
    private nonisolated func route(_ message:[String:Any]) {
        let receipt = message["receipt"] as? String
        guard let json = receipt ?? (message["snapshot"] as? String) else { return }
        Task { @MainActor in self.receive(json,isReceipt:receipt != nil) }
    }
    nonisolated func session(_ session:WCSession, activationDidCompleteWith state:WCSessionActivationState, error:Error?) {
        if state == .activated { route(session.receivedApplicationContext) }
    }
    nonisolated func sessionReachabilityDidChange(_ session:WCSession) {
        if session.isReachable { Task { @MainActor in self.push() } }
    }
    nonisolated func session(_ session:WCSession, didReceiveApplicationContext context:[String:Any]) { route(context) }
    nonisolated func session(_ session:WCSession, didReceiveMessage message:[String:Any]) { route(message) }
    nonisolated func session(_ session:WCSession, didReceiveUserInfo userInfo:[String:Any]) { route(userInfo) }

    func stopHeart() {
        if let query { health.stop(query) }
        query = nil; samples.removeAll(); bpm = nil
    }
    func startHeart() async {
        guard query == nil, HKHealthStore.isHealthDataAvailable(),
              let type = HKObjectType.quantityType(forIdentifier:.heartRate) else { return }
        do { try await health.requestAuthorization(toShare:[],read:[type]) }
        catch { status = "Pulso no disponible"; return }
        let pred = HKQuery.predicateForSamples(withStart:Date(),end:nil)
        let handler: (HKAnchoredObjectQuery,[HKSample]?,[HKDeletedObject]?,HKQueryAnchor?,Error?) -> Void = { [weak self] _, batch, _, _, _ in
            let rows = (batch as? [HKQuantitySample] ?? []).map {
                ($0.endDate,Int($0.quantity.doubleValue(for:HKUnit.count().unitDivided(by:.minute())).rounded()))
            }
            Task { @MainActor in
                guard let self, self.query != nil else { return }
                for (time,value) in rows where (30...240).contains(value) && abs(time.timeIntervalSinceNow) < 10 {
                    if let prev = self.samples.last, time <= prev.0 { continue }
                    self.bpm = value
                    self.samples.append((time,value))
                    self.samples = Array(self.samples.suffix(100))
                }
            }
        }
        let q = HKAnchoredObjectQuery(type:type,predicate:pred,anchor:nil,limit:HKObjectQueryNoLimit,resultsHandler:handler)
        q.updateHandler = handler
        query = q; health.execute(q)
    }
}

struct GYMWatchView: View {
    @StateObject private var store = GymWatchStore()
    @State private var index = 0
    @State private var kg = 0.0
    @State private var reps = 1
    @Environment(\.scenePhase) private var phase

    var body: some View {
        if let snap = store.snapshot, !snap.exercises.isEmpty {
            let idx = min(index,snap.exercises.count-1)
            let card = snap.exercises[idx]
            let n = store.done(card)
            ScrollView {
                VStack(alignment:.leading,spacing:6) {
                    Text("\(idx+1)/\(snap.exercises.count) · \(store.status)").font(.caption2)
                    Text(card.name).font(.headline)
                    Text(card.reason_simple).font(.caption2)
                    if snap.closed || !snap.editable { Text("Turno cerrado") }
                    else if n >= card.target_sets { Text("Completado ✓") }
                    else {
                        Stepper("\(kg.formatted()) kg",value:$kg,in:0...1000,step:max(0.01,card.step_kg))
                        Stepper("\(reps) reps",value:$reps,in:1...100)
                        Button("✓ Serie \(n+1)/\(card.target_sets)") { store.log(card,kg,reps) }.tint(.mint)
                    }
                    if store.deadline > Date() { Text(store.deadline,style:.timer).monospacedDigit() }
                    if let bpm = store.bpm { Text("♥ \(bpm)") }
                    else if snap.editable { Button("Leer pulso") { Task { await store.startHeart() } } }
                    HStack {
                        Button("←") { index = idx-1 }.disabled(idx==0)
                        Button("→") { index = idx+1 }.disabled(idx+1>=snap.exercises.count)
                    }
                }
            }
            .task(id:snap.session_id) { index = snap.exercises.firstIndex(where:{store.done($0)<$0.target_sets}) ?? 0 }
            .task(id:snap.session_id+card.ex_id+String(n)) { kg = card.done.last?.kg ?? card.target_kg; reps = card.target_reps }
            .task(id:phase) {
                while phase == .active && !Task.isCancelled {
                    store.tick()
                    try? await Task.sleep(nanoseconds:1_000_000_000)
                }
            }
        } else { Text("Abre Hoy en el celular para sincronizar.") }
    }
}
