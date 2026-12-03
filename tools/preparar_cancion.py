#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
preparar_cancion.py - Prepara una canción para la app Aprender Guitarra.

Para cada canción:
  1. Crea una carpeta de salida y copia el original como "<nombre> (mix).<ext>".
  2. Separa la mezcla en 6 pistas con Demucs (paquete audio-separator):
     Guitar, Vocals, Drums, Bass, Piano y Other.
  3. Detecta pulsos y compases con Beat This! (o librosa como alternativa)
     y los guarda en beats.json.

Se ejecuta una sola vez por canción, en tu PC. La app solo lee los
ficheros que se generan aquí.

Uso:
  python tools/preparar_cancion.py CANCION.mp3
  python tools/preparar_cancion.py CARPETA_CON_CANCIONES --salida DESTINO
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import statistics
import sys
from pathlib import Path

EXTENSIONES_AUDIO = {".mp3", ".wav", ".flac", ".ogg", ".m4a"}
PISTAS = ["Guitar", "Vocals", "Drums", "Bass", "Piano", "Other"]
PATRON_PISTA = re.compile(r"\((guitar|vocals|drums|bass|piano|other)\)", re.IGNORECASE)
PATRON_MIX = re.compile(r"\(mix\)", re.IGNORECASE)
MODELO_POR_DEFECTO = "htdemucs_6s.yaml"

# Importación opcional: si falta, se avisa al separar y se sigue con los pulsos.
try:
    from audio_separator.separator import Separator
except Exception:  # ImportError u otro fallo de carga (p. ej. torch)
    Separator = None


def pista_de_fichero(nombre: str) -> str | None:
    """Devuelve 'Guitar', 'Vocals', etc. si el nombre contiene una pista; si no, None."""
    coincidencias = PATRON_PISTA.findall(nombre)
    if coincidencias:
        return coincidencias[-1].capitalize()
    # Alternativa: buscar el nombre de la pista como texto suelto.
    for pista in PISTAS:
        if pista.lower() in nombre.lower():
            return pista
    return None


def recoger_entradas(entrada: Path) -> list[Path]:
    """Un fichero de audio, o todos los de una carpeta (sin pistas ya separadas ni mezclas)."""
    if entrada.is_file():
        return [entrada]
    if entrada.is_dir():
        return sorted(
            f for f in entrada.iterdir()
            if f.is_file()
            and f.suffix.lower() in EXTENSIONES_AUDIO
            and pista_de_fichero(f.stem) is None
            and not PATRON_MIX.search(f.stem)
        )
    return []


def separar_pistas(mix: Path, carpeta: Path, base: str, modelo: str) -> None:
    """Separa el mix en pistas y renombra cada salida a '<base> (Pista).wav'."""
    if Separator is None:
        print("  [aviso] No está instalado 'audio-separator'. Instálalo con:")
        print('          pip install "audio-separator[cpu]"   (o [gpu] si tienes NVIDIA)')
        print("          Se omite la separación de pistas y se continúa con los pulsos.")
        return

    print(f"  Separando pistas con {modelo} (en CPU puede tardar varios minutos)...")
    separador = Separator(output_dir=str(carpeta), output_format="WAV")
    separador.load_model(model_filename=modelo)
    salidas = separador.separate(str(mix))

    for salida in salidas:
        ruta = Path(salida)
        if not ruta.is_absolute():
            ruta = carpeta / ruta
        pista = pista_de_fichero(ruta.name)
        if pista is None or pista not in PISTAS:
            print(f"  [aviso] No reconozco la pista en '{ruta.name}'; se deja como está.")
            continue
        destino = carpeta / f"{base} ({pista}).wav"
        if ruta.resolve() != destino.resolve():
            ruta.replace(destino)  # sustituye si ya existía
        print(f"    - {destino.name}")


def _beats_beat_this(audio: Path) -> tuple[list[float], set[float]]:
    """Beat This!: devuelve (tiempos de pulsos, tiempos de compases) en segundos."""
    from beat_this.inference import File2Beats  # puede lanzar ImportError
    import torch

    dispositivo = "cuda" if torch.cuda.is_available() else "cpu"
    f2b = File2Beats(checkpoint_path="final0", device=dispositivo, dbn=False)
    pulsos, compases = f2b(str(audio))
    tiempos = [float(t) for t in pulsos]
    compas_set = {round(float(t), 3) for t in compases}
    return tiempos, compas_set


def _beats_librosa(audio: Path) -> tuple[list[float], set[float]]:
    """Alternativa con librosa: el primer pulso de cada 4 es el compás."""
    import librosa  # puede lanzar ImportError

    y, sr = librosa.load(str(audio), sr=None, mono=True)
    _, cuadros = librosa.beat.beat_track(y=y, sr=sr, units="frames")
    tiempos = [float(t) for t in librosa.frames_to_time(cuadros, sr=sr)]
    compas_set = {round(t, 3) for t in tiempos[::4]}
    return tiempos, compas_set


def generar_beats(audio: Path, carpeta: Path) -> None:
    """Detecta pulsos y escribe beats.json en la carpeta de la canción."""
    resultado = None
    for motor, funcion in (("beat_this", _beats_beat_this), ("librosa", _beats_librosa)):
        try:
            tiempos, compases = funcion(audio)
            resultado = (motor, tiempos, compases)
            break
        except ImportError:
            continue  # no instalado: probamos el siguiente
        except Exception as error:  # fallo al analizar: probamos el siguiente
            print(f"  [aviso] {motor} falló: {error}")

    if resultado is None:
        print("  [error] No hay detector de pulsos disponible. Instala una de estas opciones:")
        print("          pip install https://github.com/CPJKU/beat_this/archive/main.zip")
        print("          pip install librosa")
        return

    motor, tiempos, compases = resultado
    intervalos = [b - a for a, b in zip(tiempos, tiempos[1:]) if b > a]
    bpm = round(60.0 / statistics.median(intervalos), 1) if intervalos else None
    datos = {
        "bpm": bpm,
        "beats": [{"time": round(t, 3), "downbeat": round(t, 3) in compases} for t in tiempos],
        "fuente": motor,
    }
    (carpeta / "beats.json").write_text(
        json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"  Pulsos: {len(tiempos)} detectados, {bpm} BPM ({motor}).")


def procesar_cancion(origen: Path, carpeta: Path, modelo: str,
                     sin_separar: bool, sin_pulsos: bool) -> None:
    """Copia el original, separa pistas y detecta pulsos en la carpeta indicada."""
    base, ext = origen.stem, origen.suffix
    carpeta.mkdir(parents=True, exist_ok=True)
    mix = carpeta / f"{base} (mix){ext}"
    if mix.resolve() != origen.resolve():
        shutil.copy2(origen, mix)
    print(f"  Original copiado como '{mix.name}'.")

    if not sin_separar:
        separar_pistas(mix, carpeta, base, modelo)

    if not sin_pulsos:
        # La batería da pulsos más estables; si no existe, usamos la mezcla.
        bateria = carpeta / f"{base} (Drums).wav"
        generar_beats(bateria if bateria.exists() else mix, carpeta)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Separa pistas y detecta pulsos de canciones para Aprender Guitarra."
    )
    parser.add_argument("entrada", type=Path,
                        help="Archivo de audio, o carpeta con varias canciones")
    parser.add_argument("--salida", type=Path,
                        help="Carpeta madre donde crear la carpeta de cada canción "
                             "(por defecto, junto al original)")
    parser.add_argument("--modelo", default=MODELO_POR_DEFECTO,
                        help=f"Modelo de separación (por defecto {MODELO_POR_DEFECTO}, 6 pistas)")
    parser.add_argument("--sin-separar", action="store_true",
                        help="No separar pistas (solo copiar y detectar pulsos)")
    parser.add_argument("--sin-pulsos", action="store_true",
                        help="No detectar pulsos (solo copiar y separar pistas)")
    args = parser.parse_args(argv)

    entradas = recoger_entradas(args.entrada)
    if not entradas:
        print(f"No encuentro audio ({', '.join(sorted(EXTENSIONES_AUDIO))}) en: {args.entrada}")
        return 1

    carpetas_listas: list[Path] = []
    fallos = 0
    for origen in entradas:
        print(f"\nCanción: {origen.name}")
        madre = args.salida if args.salida else origen.parent
        carpeta = madre / origen.stem
        try:
            procesar_cancion(origen, carpeta, args.modelo, args.sin_separar, args.sin_pulsos)
            carpetas_listas.append(carpeta)
        except Exception as error:  # un fallo no detiene el resto de canciones
            fallos += 1
            print(f"  [error] No se pudo procesar: {error}")

    print("\n=== Resumen ===")
    for carpeta in carpetas_listas:
        print(f"Listo: {carpeta}")
        print(f"  Arrastra la carpeta '{carpeta.name}' a la Biblioteca de la app.")
    if fallos:
        print(f"{fallos} canción(es) con error. Revisa los mensajes de arriba.")
    return 1 if fallos else 0


if __name__ == "__main__":
    if sys.version_info < (3, 10):
        print("Necesitas Python 3.10 o superior (recomendado 3.11).")
        sys.exit(1)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
