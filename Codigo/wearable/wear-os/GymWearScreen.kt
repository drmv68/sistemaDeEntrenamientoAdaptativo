package com.gymadaptativo.wear

import android.app.Activity
import android.os.*
import android.view.Gravity
import android.widget.*
import android.graphics.Color
import com.google.android.gms.wearable.*
import org.json.JSONObject
import java.time.Instant
import java.util.UUID
import kotlin.math.*

class GymWearScreen : Activity(), MessageClient.OnMessageReceivedListener {
    private val store by lazy { getSharedPreferences("sync",MODE_PRIVATE) }
    private val messages by lazy { Wearable.getMessageClient(this) }
    private val handler = Handler(Looper.getMainLooper())
    private val device by lazy { store.getString("device",null) ?: UUID.randomUUID().toString().also {
        store.edit().putString("device",it).commit()
    } }
    private var snapshot: JSONObject? = null
    private var peer: String? = null
    private var index = 0
    private var kg = 0.0
    private var reps = 1
    private var until = 0L
    private var notice = ""
    private var timer: TextView? = null
    private var nextSend = 0L
    private val session get() = snapshot?.optString("session_id").orEmpty()
    private val queue get() = store.all.filterKeys { it.startsWith("pending:") }.values
        .mapNotNull { runCatching { JSONObject(it as String) }.getOrNull() }
        .filter { it.optString("session_id") == session }.sortedBy { it.optString("recorded_at") }

    override fun onCreate(saved: Bundle?) {
        super.onCreate(saved)
        snapshot = store.getString("snapshot",null)?.let { JSONObject(it) }
        until = store.getLong("until",0L)
        show(true)
    }
    override fun onResume() {
        super.onResume()
        messages.addListener(this)
        nextSend = 0L
        handler.post(tick)
    }
    override fun onPause() {
        handler.removeCallbacks(tick)
        messages.removeListener(this)
        super.onPause()
    }
    private fun connect() {
        Wearable.getNodeClient(this).connectedNodes.addOnSuccessListener { nodes ->
            val node = nodes.singleOrNull()
            peer = node?.id
            if (node != null) {
                messages.sendMessage(node.id,"/gym/ready",byteArrayOf())
                sendFirst()
            }
        }
    }
    private fun sendFirst() {
        val node = peer ?: return
        val e = queue.firstOrNull() ?: return
        messages.sendMessage(node,"/gym/event",e.toString().toByteArray())
    }
    private fun haptic(ms: Long) {
        getSystemService(Vibrator::class.java)?.vibrate(VibrationEffect.createOneShot(ms,VibrationEffect.DEFAULT_AMPLITUDE))
    }
    private val tick = object : Runnable {
        override fun run() {
            val now = System.currentTimeMillis()
            if (now >= nextSend) {
                connect()
                nextSend = now + if (queue.isEmpty()) 30000 else 8000
            }
            if (until > 0 && until <= now) { until = 0; store.edit().remove("until").apply(); haptic(150) }
            timer?.text = if (until > now) "Descanso ${(until-now+999)/1000} s" else ""
            handler.postDelayed(this,if (until>now) 1000L else 4000L)
        }
    }
    override fun onMessageReceived(event:MessageEvent) {
        if (event.sourceNodeId != peer) return
        val value = runCatching { JSONObject(String(event.data)) }.getOrNull() ?: return
        runOnUiThread {
            when (event.path) {
                "/gym/snapshot" -> accept(value)
                "/gym/receipt" -> {
                    val receipt = value.optJSONObject("receipt") ?: return@runOnUiThread
                    if (receipt.optString("session_id") != session || receipt.optString("device_id") != device) return@runOnUiThread
                    val key = "pending:"+receipt.optString("event_id")
                    if (!store.contains(key)) return@runOnUiThread
                    if (receipt.optBoolean("ok")) {
                        notice = "Guardado"
                        haptic(35)
                    } else {
                        // El móvil conserva la copia rechazada en su bandeja de revisión.
                        store.edit().remove(key).commit()
                        notice = "Revisa Hoy"
                        haptic(300)
                        sendFirst()
                    }
                    show(false)
                }
            }
        }
    }
    private fun accept(next:JSONObject) {
        val old = snapshot
        val same = session == next.optString("session_id")
        if (old != null && same && next.optInt("rev") < old.optInt("rev")) return
        if (old != null && (!same || next.optInt("rev")==old.optInt("rev")) &&
            next.optString("updated_at") <= old.optString("updated_at")) return
        val cards = next.optJSONArray("exercises") ?: return
        val previous = old?.optJSONArray("exercises")?.optJSONObject(index)?.optString("ex_id")
        snapshot = next
        if (!same) index = 0
        val edit = store.edit().putString("snapshot",next.toString())
        for (i in 0 until cards.length()) {
            val done = cards.getJSONObject(i).getJSONArray("done")
            for (j in 0 until done.length()) edit.remove("pending:"+done.getJSONObject(j).getString("id"))
        }
        next.optJSONArray("deleted_ids")?.let { ids ->
            for (i in 0 until ids.length()) edit.remove("pending:"+ids.getString(i))
        }
        edit.commit()
        if (queue.isEmpty() || next.optBoolean("closed")) {
            until = next.optLong("rest_until").takeIf { it > System.currentTimeMillis() } ?: 0L
            store.edit().putLong("until",until).apply()
            notice = "Al día"
        }
        if (!same) index = (0 until cards.length()).firstOrNull {
            val c = cards.getJSONObject(it)
            c.getJSONArray("done").length()<c.optInt("target_sets")
        } ?: 0
        show(!same || previous!=cards.optJSONObject(index)?.optString("ex_id") || old?.optInt("rev")!=next.optInt("rev"))
        sendFirst()
    }
    private fun log(card:JSONObject,n:Int) {
        val s = snapshot ?: return
        if (!s.optBoolean("editable") || s.optBoolean("closed") || n>=card.optInt("target_sets")) return
        val id = UUID.randomUUID().toString()
        val time = Instant.now().toString()
        val set = JSONObject().put("id",id).put("ex_id",card.getString("ex_id")).put("set_idx",n+1)
            .put("kg",kg).put("reps",reps).put("rir",card.optDouble("target_rir",0.0).roundToInt())
            .put("tech",4).put("pain",0).put("done_at",time).put("effort_reported",false)
        val e = JSONObject().put("event_id",id).put("type","set").put("set",set).put("device_id",device)
            .put("confirmed",true).put("recorded_at",time).put("session_id",session)
        for (key in listOf("run_id","date","day_key")) e.put(key,s.getString(key))
        until = if (n+1<card.optInt("target_sets")) System.currentTimeMillis()+1000L*card.optInt("rest_s") else 0L
        val saved = store.edit().putString("pending:"+id,e.toString()).putLong("until",until).commit()
        notice = if (saved) "Pendiente" else "Revisa el almacenamiento"
        haptic(if (saved) 20 else 300)
        show(false)
        sendFirst()
    }
    private fun show(reset:Boolean) {
        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(24,44,24,44)
        }
        setContentView(ScrollView(this).apply { addView(column) })
        fun label(value:String) = TextView(this).apply {
            text = value; gravity = Gravity.CENTER; setTextColor(Color.WHITE); column.addView(this)
        }
        fun button(value:String, action:()->Unit) {
            column.addView(Button(this).apply { text = value; setOnClickListener { action() } })
        }
        val cards = snapshot?.optJSONArray("exercises")
        if (cards == null || cards.length()==0) { label("Abre Hoy en tu móvil"); return }
        index = index.coerceIn(0,cards.length()-1)
        val card = cards.getJSONObject(index)
        val done = card.getJSONArray("done")
        val n = done.length()+queue.count { it.getJSONObject("set").getString("ex_id")==card.getString("ex_id") }
        if (reset) {
            kg = done.optJSONObject(done.length()-1)?.optDouble("kg") ?: card.optDouble("target_kg",0.0)
            reps = card.optInt("target_reps",1)
        }
        val step = max(0.01,card.optDouble("step_kg",2.5))
        label("${index+1}/${cards.length()} · $notice")
        label(card.getString("name"))
        if (snapshot?.optBoolean("editable")!=true || snapshot?.optBoolean("closed")==true) label("Turno cerrado")
        else if (n>=card.optInt("target_sets")) label("Completado ✓")
        else {
            label("$kg kg × $reps")
            button("✓ Serie ${n+1} de ${card.optInt("target_sets")}") { log(card,n) }
            button("− kg") { kg = max(0.0,kg-step); show(false) }
            button("+ kg") { kg = min(1000.0,kg+step); show(false) }
            button("− rep") { reps = max(1,reps-1); show(false) }
            button("+ rep") { reps = min(100,reps+1); show(false) }
        }
        timer = label("")
        if (index>0) button("Anterior") { index--; show(true) }
        if (index+1<cards.length()) button("Siguiente") { index++; show(true) }
        label(card.optString("reason_simple"))
    }
}
