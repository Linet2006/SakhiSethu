import { useCallback, useEffect, useRef, useState } from 'react';

export const INDIAN_VOICE_LANGUAGES = [
    { code: 'en-IN', label: 'English (India)' },
    { code: 'hi-IN', label: 'हिन्दी (Hindi)' },
    { code: 'kn-IN', label: 'ಕನ್ನಡ (Kannada)' },
    { code: 'ta-IN', label: 'தமிழ் (Tamil)' },
    { code: 'te-IN', label: 'తెలుగు (Telugu)' },
    { code: 'mr-IN', label: 'मराठी (Marathi)' },
];

export function useVoiceIO(defaultLang = 'en-IN') {
    const [language, setLanguage] = useState(defaultLang);
    const [listening, setListening] = useState(false);
    const [speaking, setSpeaking] = useState(false);
    const recognitionRef = useRef(null);

    const hasRecognition =
        typeof window !== 'undefined' &&
        Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
    const hasSynthesis = typeof window !== 'undefined' && Boolean(window.speechSynthesis);

    const stopListening = useCallback(() => {
        if (recognitionRef.current) {
            try {
                recognitionRef.current.stop();
            } catch {
                // Ignore stop errors
            }
            recognitionRef.current = null;
        }
        setListening(false);
    }, []);

    const startListening = useCallback(
        (onTranscript, onError) => {
            if (!hasRecognition) {
                onError?.('Voice recognition is not supported in this browser.');
                return;
            }
            stopListening();

            const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
            const recognition = new SpeechRec();
            recognition.lang = language;
            recognition.interimResults = false;
            recognition.maxAlternatives = 1;

            recognition.onresult = (event) => {
                const text = event.results?.[0]?.[0]?.transcript || '';
                if (text && onTranscript) onTranscript(text);
            };
            recognition.onerror = (event) => {
                setListening(false);
                onError?.(event.error || 'Voice recognition error.');
            };
            recognition.onend = () => {
                setListening(false);
                recognitionRef.current = null;
            };

            recognitionRef.current = recognition;
            setListening(true);
            try {
                recognition.start();
            } catch {
                setListening(false);
            }
        },
        [hasRecognition, language, stopListening]
    );

    const stopSpeaking = useCallback(() => {
        if (hasSynthesis) {
            window.speechSynthesis.cancel();
        }
        setSpeaking(false);
    }, [hasSynthesis]);

    const speak = useCallback(
        (text) => {
            if (!hasSynthesis || !text) return;
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(String(text));
            utterance.lang = language;
            utterance.onstart = () => setSpeaking(true);
            utterance.onend = () => setSpeaking(false);
            utterance.onerror = () => setSpeaking(false);
            window.speechSynthesis.speak(utterance);
        },
        [hasSynthesis, language]
    );

    useEffect(() => {
        return () => {
            stopListening();
            stopSpeaking();
        };
    }, [stopListening, stopSpeaking]);

    return {
        language,
        setLanguage,
        listening,
        speaking,
        supported: { recognition: hasRecognition, synthesis: hasSynthesis },
        startListening,
        stopListening,
        speak,
        stopSpeaking,
    };
}
