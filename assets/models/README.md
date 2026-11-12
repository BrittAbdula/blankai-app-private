# Local face detector

BlazeFace short-range float16, version 1, from Google's MediaPipe model distribution:
https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite

SHA-256: b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f

Model documentation: https://developers.google.com/edge/mediapipe/solutions/vision/face_detector
MediaPipe project/license: https://github.com/google-ai-edge/mediapipe

OCR and vision runtimes are copied from the pinned npm dependencies by
`scripts/prepare-privacy-assets.mjs`. Runtime/model files are served from this
site; detection does not call a remote inference service. Rebuild asset path v1
when changing pinned runtime/model versions.
