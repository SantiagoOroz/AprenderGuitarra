# Herramientas de preparación de canciones

`preparar_cancion.py` prepara una canción para la app Aprender Guitarra. Se
ejecuta una vez por canción, en tu PC. Hace tres cosas:

1. Crea una carpeta con el nombre de la canción y copia el original como `<nombre> (mix).mp3` (o la extensión que tuviera).
2. Separa la mezcla en 6 pistas con Demucs (`htdemucs_6s`): `(Guitar)`, `(Vocals)`, `(Drums)`, `(Bass)`, `(Piano)` y `(Other)`, en WAV.
3. Detecta los pulsos y los compases con Beat This! (o librosa si Beat This! no está instalado) y los guarda en `beats.json`.

Cuando termina, arrastra la carpeta a la Biblioteca de la app.

## Requisitos

- Windows 10/11.
- Python 3.11 desde [python.org](https://www.python.org/downloads/) (marca "Add python.exe to PATH" al instalar). Python 3.10 o superior también sirve.
- FFmpeg, necesario para leer y escribir audio:

```bat
winget install Gyan.FFmpeg
```

Cierra y vuelve a abrir la terminal después de instalarlo para que el comando `ffmpeg` esté disponible.

## Instalación (una sola vez)

Desde la carpeta `tools` del proyecto, en una terminal (PowerShell o CMD):

```bat
py -3.11 -m venv .venv
.venv\Scripts\activate
python -m pip install --upgrade pip
pip install "audio-separator[cpu]"
pip install librosa
pip install https://github.com/CPJKU/beat_this/archive/main.zip
```

- `audio-separator[cpu]` es la separación de pistas. Si tienes una tarjeta NVIDIA, usa `audio-separator[gpu]` para que vaya mucho más rápido.
- `beat_this` es el detector de pulsos principal. Si la instalación falla, `librosa` sirve de alternativa y el script lo usará solo.
- Opcional con GPU NVIDIA: instala antes PyTorch con CUDA siguiendo las instrucciones de [pytorch.org](https://pytorch.org/get-started/locally/) y después el resto de paquetes.

Para volver a usar el entorno en otra sesión: `cd tools` y `.venv\Scripts\activate`.

## Uso

Una canción:

```bat
python preparar_cancion.py "C:\Musica\Mi cancion.mp3"
```

Crea `C:\Musica\Mi cancion\` con el original, las pistas y `beats.json`.

Una carpeta con varias canciones (procesa cada audio que no sea ya una pista ni una mezcla):

```bat
python preparar_cancion.py "C:\Musica\Canciones"
```

Elegir la carpeta de destino:

```bat
python preparar_cancion.py "C:\Musica\Mi cancion.mp3" --salida "D:\AprenderGuitarra\Canciones"
```

Solo pulsos, sin separar pistas (rápido, para probar):

```bat
python preparar_cancion.py "C:\Musica\Mi cancion.mp3" --sin-separar
```

Solo pistas, sin pulsos:

```bat
python preparar_cancion.py "C:\Musica\Mi cancion.mp3" --sin-pulsos
```

Ayuda completa: `python preparar_cancion.py --help`.

## Cuánto tarda

En CPU, separar una canción de unos 4 minutos tarda varios minutos (a menudo entre 5 y 15, según tu procesador). Con GPU NVIDIA baja a menos de un minuto. La detección de pulsos tarda pocos segundos.

## Alternativa sin Python: Ultimate Vocal Remover (GUI)

Si no quieres instalar Python, puedes usar [Ultimate Vocal Remover](https://github.com/Anjok07/ultimatevocalremovergui/releases) (gratuito, instalador para Windows):

1. Elige un modelo de 6 pistas (por ejemplo, `MDX23C` o un modelo Demucs de 6 stems) y exporta todas las pistas en WAV.
2. Asegúrate de que los nombres de los ficheros contengan `Guitar`, `Vocals`, `Drums`, `Bass`, `Piano` u `Other`.
3. Arrastra esos ficheros a una carpeta con el nombre de la canción dentro de la Biblioteca de la app.

Esta alternativa no genera `beats.json`. Si lo necesitas, ejecuta después `preparar_cancion.py --sin-separar` sobre el original para obtenerlo.
