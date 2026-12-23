# Werkzeug-Sammlung

Werkzeuge, die jedes Jarv-OS mitbringt. Jedes liegt in einem eigenen Ordner und läuft im Arbeitsplatz des Agenten. Im Arbeitsplatz unter „Skills & Tools → Tools“ gehören sie zu den Systemwerkzeugen.

Ein Werkzeug besteht aus zwei Dateien:

- **`tool.json`** beschreibt es für den Agenten:

  ```json
  {
    "name": "read_image_text",
    "description": "Read the text in an image or scanned PDF page (OCR) in the workspace.",
    "input": {
      "path": { "type": "string", "description": "Path of the image, relative to the home" }
    },
    "timeoutSeconds": 120
  }
  ```

  `name` in `snake_case`, eindeutig unter allen Werkzeugen. `description` auf Englisch, wie alle Anweisungen an den Agenten: Was es tut und wann er es nimmt. Jede Eingabe hat `type` (`string`, `number` oder `boolean`), `description` und auf Wunsch `"optional": true`. `timeoutSeconds` ist höchstens 600.

- **`run.sh`** ist das Skript. Es läuft mit `bash` im Zuhause des Agenten, als Nutzer ohne Root-Rechte. Jede Eingabe steht in `JARVOS_INPUT_<NAME>` (Name in Großbuchstaben), alle zusammen als JSON in `JARVOS_INPUT`. Was das Skript ausgibt, bekommt der Agent als Antwort (höchstens 20 000 Zeichen); endet es mit einem Fehler, bekommt er die Fehlerausgabe.

Braucht ein Werkzeug ein Programm, kommt es im selben Pull-Request in die Stufe `workspace` des [Dockerfile](../Dockerfile). Eingaben sind nicht vertrauenswürdig: Immer in Anführungszeichen verwenden (`"$JARVOS_INPUT_PATH"`), nie mit `eval`. Der Core liest die Sammlung beim Start; was sich nicht lesen lässt, überspringt er mit einer Warnung im Log.
