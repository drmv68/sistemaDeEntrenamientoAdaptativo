package com.gymadaptativo.wear

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material.Button
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.Text

data class WearExerciseState(
  val exId: String,
  val name: String,
  val stepKg: Double,
  val targetSets: Int,
  val targetReps: Int,
  val targetKg: Double,
  val doneCount: Int,
  val reasonSimple: String,
  val restSeconds: Int,
  val tempoHint: String? = null,
)

/**
 * Espejo Jetpack Compose para Galaxy Watch / Wear OS.
 * Consume el mismo WatchSessionSnapshot vía Google Play Services DataClient/MessageClient.
 */
@Composable
fun GymWearScreen(
  card: WearExerciseState?,
  bpm: Int?,
  restRemaining: Int,
  onLogSet: (kg: Double, reps: Int) -> Unit,
  onAddRest: () -> Unit,
  onNextExercise: () -> Unit,
) {
  if (card == null) {
    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.Center) {
      Text("Abre Hoy en tu Android para enviar la sesión al reloj.")
    }
    return
  }

  var kg by remember(card.exId) { mutableDoubleStateOf(card.targetKg) }
  var reps by remember(card.exId) { mutableIntStateOf(card.targetReps) }

  Column(
    modifier = Modifier.fillMaxSize().padding(14.dp),
    verticalArrangement = Arrangement.spacedBy(6.dp),
  ) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
      Text("Serie ${card.doneCount + 1}/${card.targetSets}")
      if (bpm != null && bpm > 0) Text("♥ $bpm")
    }
    Text(card.name, maxLines = 2)
    Text(card.reasonSimple, maxLines = 2)
    card.tempoHint?.let { Text(it, maxLines = 1) }

    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
      Chip(onClick = { kg = (kg - card.stepKg).coerceAtLeast(0.0) }, label = { Text("-${card.stepKg}") })
      Text("${kg}kg × $reps")
      Chip(onClick = { kg += card.stepKg }, label = { Text("+${card.stepKg}") })
    }

    Button(onClick = { onLogSet(kg, reps) }, modifier = Modifier.fillMaxWidth()) {
      Text("✓ Hecho")
    }

    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
      if (restRemaining > 0) {
        Chip(onClick = onAddRest, label = { Text("${restRemaining}s +15") })
      }
      Chip(onClick = onNextExercise, label = { Text("Siguiente →") })
    }
  }
}
