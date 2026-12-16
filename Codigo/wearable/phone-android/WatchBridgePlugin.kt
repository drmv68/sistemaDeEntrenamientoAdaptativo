package com.gymadaptativo.app

import com.getcapacitor.*
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.gms.wearable.*
import org.json.JSONArray
import org.json.JSONObject

@CapacitorPlugin(name = "WatchBridge")
class WatchBridgePlugin : Plugin(), MessageClient.OnMessageReceivedListener {
    private val messages by lazy { Wearable.getMessageClient(context) }
    private val nodes by lazy { Wearable.getNodeClient(context) }
    @Volatile private var peer: String? = null
    @Volatile private var session = ""


    override fun load() { messages.addListener(this) }
    override fun handleOnDestroy() { messages.removeListener(this) }

    @PluginMethod fun status(call: PluginCall) {
        nodes.connectedNodes.addOnSuccessListener { devices ->
            val node = devices.singleOrNull()
            val result = JSObject()
            result.put("connected", node != null)
            result.put("name", node?.displayName ?: "Wear OS")
            call.resolve(result)
        }.addOnFailureListener { call.reject("Enlace no disponible") }
    }

    @PluginMethod fun updateContext(call: PluginCall) {
        val snap = call.getObject("snapshot") ?: return call.reject("Turno ausente")
        val data = snap.toString().toByteArray()
        if (data.size >= 96000) return call.reject("Turno demasiado grande")
        nodes.connectedNodes.addOnSuccessListener { devices ->
            val node = devices.singleOrNull() ?: return@addOnSuccessListener call.reject("Conecta un solo reloj")
            peer = node.id
            session = snap.getString("session_id").orEmpty()

            messages.sendMessage(node.id,"/gym/snapshot",data)
                .addOnSuccessListener { call.resolve() }
                .addOnFailureListener { call.reject("Sin enlace con el reloj") }
        }.addOnFailureListener { call.reject("Reloj no disponible") }
    }

    @PluginMethod fun sendMessage(call: PluginCall) {
        val node = peer ?: return call.reject("Sin enlace")
        val body = call.getObject("payload") ?: return call.reject("Falta el recibo")
        messages.sendMessage(node,"/gym/receipt",body.toString().toByteArray())
            .addOnSuccessListener { call.resolve() }
            .addOnFailureListener { call.reject("Recibo pendiente") }
    }

    override fun onMessageReceived(event: MessageEvent) {
        if (event.path == "/gym/ready") {

            notifyListeners("watchEvent", JSObject().apply { put("ready",true) })
            return
        }
        if (event.sourceNodeId != peer || event.path != "/gym/event" || event.data.size > 8000) return
        val value = runCatching { JSONObject(String(event.data)) }.getOrNull() ?: return
        if (session.isEmpty() || value.optString("session_id") != session) return
        notifyListeners("watchEvent", JSObject().apply { put("events",JSONArray().put(value)) })
    }
}
