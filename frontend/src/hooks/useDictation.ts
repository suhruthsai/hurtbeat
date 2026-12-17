/**
 * Voice dictation via the browser's Web Speech API, for patients for whom
 * typing is painful (migraine, arthritis, tremor).
 *
 * Progressive enhancement: `supported` is false where the API is missing
 * (e.g. Firefox), and the UI hides the microphone. Privacy: in Chrome the
 * audio is processed by the browser vendor's speech service, which the UI
 * states next to the button.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

/** The subset of the Web Speech API used here (not in every TS DOM lib). */
interface RecognitionResultEvent {
  resultIndex: number
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>
}

interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: RecognitionResultEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}

type RecognitionConstructor = new () => Recognition

function recognitionConstructor(): RecognitionConstructor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

const ERROR_MESSAGES: Record<string, string> = {
  'not-allowed': 'Microphone access was blocked. Allow it in your browser to dictate.',
  'service-not-allowed': 'Microphone access was blocked. Allow it in your browser to dictate.',
  'no-speech': 'We didn’t hear anything. Try again, or type instead.',
  'audio-capture': 'No microphone was found.',
  network: 'Dictation needs an internet connection. You can still type.',
}

export function useDictation(onText: (text: string) => void) {
  const [listening, setListening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const recognition = useRef<Recognition | null>(null)
  const onTextRef = useRef(onText)
  useEffect(() => {
    onTextRef.current = onText
  }, [onText])

  const supported = recognitionConstructor() !== null

  const stop = useCallback(() => recognition.current?.stop(), [])

  const start = useCallback(() => {
    const Constructor = recognitionConstructor()
    if (!Constructor) return
    const instance = new Constructor()
    instance.lang = navigator.language || 'en-GB'
    instance.continuous = false
    instance.interimResults = false
    instance.onresult = (event) => {
      let text = ''
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]
        if (result?.isFinal) text += result[0].transcript
      }
      if (text.trim()) onTextRef.current(text.trim())
    }
    instance.onerror = (event) => {
      if (event.error !== 'aborted') setError(ERROR_MESSAGES[event.error] ?? 'Dictation stopped unexpectedly. You can still type.')
    }
    instance.onend = () => setListening(false)
    recognition.current = instance
    setError(null)
    setListening(true)
    try {
      instance.start()
    } catch {
      setListening(false)
      setError('Dictation could not start. You can still type.')
    }
  }, [])

  useEffect(() => () => recognition.current?.stop(), [])

  return { supported, listening, error, start, stop }
}
