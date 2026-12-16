import Capacitor
import WatchConnectivity

final class GymViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(WatchBridgePlugin())
    }
}

@objc(WatchBridgePlugin)
public final class WatchBridgePlugin: CAPPlugin, CAPBridgedPlugin, WCSessionDelegate {
    public let identifier = "WatchBridgePlugin"
    public let jsName = "WatchBridge"
    public let pluginMethods = ["status","updateContext","sendMessage"].map {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }
    private var waiting: (String, CAPPluginCall)?
    private var current = ""
    public override func load() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }
    @objc func status(_ call: CAPPluginCall) {
        let s = WCSession.default
        call.resolve(["connected":s.activationState == .activated && s.isPaired && s.isWatchAppInstalled && s.isReachable, "name":"Apple Watch"])
    }
    @objc func updateContext(_ call: CAPPluginCall) {
        guard let snap = call.getObject("snapshot"), let id = snap["session_id"] as? String,
              let data = try? JSONSerialization.data(withJSONObject:snap),
              let json = String(data:data, encoding:.utf8) else { call.reject("Turno inválido"); return }
        DispatchQueue.main.async {
            self.current = id
            self.waiting?.1.reject("Turno actualizado")
            self.waiting = (json,call)
            self.publish()
        }
    }
    private func publish() {
        let s = WCSession.default
        guard s.activationState == .activated, let (json,call) = waiting else { return }
        waiting = nil
        guard s.isPaired && s.isWatchAppInstalled else { call.reject("Instala el compañero en el reloj"); return }
        do {
            let message = ["snapshot":json]
            try s.updateApplicationContext(message)
            if s.isReachable { s.sendMessage(message,replyHandler:nil) }
            call.resolve()
        } catch { call.reject("Enlace pendiente",nil,error) }
    }
    @objc func sendMessage(_ call: CAPPluginCall) {
        guard let payload = call.getObject("payload"),
              let data = try? JSONSerialization.data(withJSONObject:payload),
              let json = String(data:data, encoding:.utf8) else { call.reject("Sin recibo"); return }
        let s = WCSession.default
        if s.isReachable { s.sendMessage(["receipt":json],replyHandler:nil) }
        else if s.activationState == .activated { s.transferUserInfo(["receipt":json]) }
        call.resolve()
    }
    private func forward(_ body:[String:Any]) {
        guard let json = body["events"] as? String, json.utf8.count < 64000 else { return }
        DispatchQueue.main.async {
            guard let events = try? JSONSerialization.jsonObject(with:Data(json.utf8)) as? [[String:Any]] else { return }
            let scoped = events.filter { ($0["session_id"] as? String) == self.current }
            if !scoped.isEmpty { self.notifyListeners("watchEvent",data:["events":scoped]) }
        }
    }
    public func session(_ session:WCSession, didReceiveMessage message:[String:Any]) { forward(message) }
    public func session(_ session:WCSession, didReceiveApplicationContext context:[String:Any]) { forward(context) }
    public func session(_ session:WCSession, activationDidCompleteWith state:WCSessionActivationState, error:Error?) {
        DispatchQueue.main.async {
            if state == .activated { self.publish() }
            else { self.waiting?.1.reject("Reloj sin activar"); self.waiting = nil }
        }
    }
    public func sessionDidBecomeInactive(_ session:WCSession) {}
    public func sessionDidDeactivate(_ session:WCSession) { current = ""; session.activate() }
}
