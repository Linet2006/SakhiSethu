import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Film,
  Image as ImageIcon,
  IndianRupee,
  Languages,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Package,
  Radio,
  Square,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { CITY_COORDINATES, ORDER_TEMPLATES } from '../data/mockDatabase';
import { uploadBuyerMedia } from '../api/buyerApi';
import { addDaysIso, buildSpecCdnUrl, nextAttachmentId } from '../utils/specHelpers';

const MAX_IMAGE_PDF_COUNT = 5;
const MAX_IMAGE_PDF_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_VIDEO_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_VIDEO_DURATION_SEC = 30;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_AUDIO_RECORD_SEC = 60;

const ALLOWED_IMAGE_PDF_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
const ALLOWED_VIDEO_TYPES = new Set(['video/mp4', 'video/webm']);
const ALLOWED_AUDIO_EXTENSIONS = ['.m4a', '.mp3', '.wav', '.ogg', '.webm'];

const SPEECH_LANGUAGES = [
  { code: 'en-IN', label: 'English (en-IN)' },
  { code: 'hi-IN', label: 'हिन्दी / Hindi (hi-IN)' },
  { code: 'kn-IN', label: 'ಕನ್ನಡ / Kannada (kn-IN)' },
];

const SIMULATED_TRANSCRIPTS = {
  GARMENTS: {
    'en-IN':
      '180 GSM organic cotton fabric, double-stitched seams, colourfast finish, sizes S to XL, kraft sleeve packaging.',
    'hi-IN':
      '180 GSM ऑर्गेनिक कॉटन कपड़ा, डबल-स्टिच सिलाई, पक्का रंग, S से XL साइज़, बिना प्लास्टिक क्राफ्ट पैकिंग।',
    'kn-IN':
      '180 GSM ಸಾವಯವ ಹತ್ತಿ ಬಟ್ಟೆ, ಡಬಲ್-ಸ್ಟಿಚ್ ಹೊಲಿಗೆ, ಬಣ್ಣ ಹೋಗದ ಫಿನಿಶ್, S ನಿಂದ XL ಗಾತ್ರಗಳು, ಕ್ರಾಫ್ಟ್ ಪ್ಯಾಕಿಂಗ್.',
    englishGloss:
      '180 GSM organic cotton fabric, double-stitched seams, colourfast finish, sizes S to XL, individual kraft sleeve packaging.',
  },
  FOOD: {
    'en-IN':
      'Fresh batch roasted millet snacks and baked cookies with 45 days shelf life, FSSAI batch code, moisture-barrier pouch.',
    'hi-IN':
      'ताज़ा भुना मिलेट स्नैक्स और बेक्ड कुकीज़, 45 दिन शेल्फ लाइफ, FSSAI बैच कोड और नमी-रोधी पाउच पैकिंग।',
    'kn-IN':
      'ತಾಜಾ ಹುರಿದ ಸಿರಿಧಾನ್ಯ ತಿಂಡಿ ಮತ್ತು ಬೇಕ್ಡ್ ಕುಕೀಸ್, 45 ದಿನಗಳ ಶೆಲ್ಫ್ ಲೈಫ್, FSSAI ಬ್ಯಾಚ್ ಕೋಡ್, ತೇವಾಂಶ-ತಡೆ ಪ್ಯಾಕಿಂಗ್.',
    englishGloss:
      'Fresh batch roasted millet snacks and baked cookies with 45 days shelf life, FSSAI batch code, moisture-barrier pouch.',
  },
  HANDICRAFTS: {
    'en-IN':
      'Handcrafted terracotta wall decor and festive gift box with Craftmark provenance tag, 3-ply corrugated divider.',
    'hi-IN':
      'हस्तनिर्मित टेराकोटा वॉल डेकोर और फेस्टिव गिफ्ट बॉक्स, क्राफ्टमार्क टैग और 3-प्लाई कॉरुगेटेड पैकिंग।',
    'kn-IN':
      'ಕೈಯಿಂದ ಮಾಡಿದ ಟೆರಾಕೋಟಾ ಗೋಡೆ ಅಲಂಕಾರ ಮತ್ತು ಗಿಫ್ಟ್ ಬಾಕ್ಸ್, ಕ್ರಾಫ್ಟ್‌ಮಾರ್ಕ್ ಟ್ಯಾಗ್, 3-ಪ್ಲೈ ಬಾಕ್ಸ್ ಪ್ಯಾಕಿಂಗ್.',
    englishGloss:
      'Handcrafted terracotta wall decor and festive gift box with Craftmark provenance tag, 3-ply corrugated divider.',
  },
};

function formatDuration(sec) {
  const whole = Math.max(0, Math.round(sec || 0));
  const m = String(Math.floor(whole / 60)).padStart(2, '0');
  const s = String(whole % 60).padStart(2, '0');
  return `${m}:${s}`;
}

async function createSamplePngBlob() {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#f3eee6';
      ctx.fillRect(0, 0, 320, 180);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(14, 14, 292, 152);
      ctx.strokeStyle = '#c2dbcc';
      ctx.lineWidth = 2;
      ctx.strokeRect(14, 14, 292, 152);
      ctx.fillStyle = '#26513e';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('SakhiSetu Sample Swatch', 30, 62);
      ctx.fillStyle = '#475569';
      ctx.font = '12px sans-serif';
      ctx.fillText('Stitch, Color & Packaging Reference', 30, 90);
      ctx.fillStyle = '#e05f06';
      ctx.fillRect(30, 112, 84, 28);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob) return blob;
    }
  }
  // Minimal 1x1 transparent PNG fallback
  const raw = atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return new Blob([bytes], { type: 'image/png' });
}

function buildCleanSpecifications(specSource, mediaSource, codeForUrls) {
  const cleanMediaUrls = mediaSource
    .map((m) => m.remoteUrl || buildSpecCdnUrl(codeForUrls, m.name))
    .filter(Boolean);
  const hasSpecs = specSource.description.trim() || cleanMediaUrls.length > 0;

  if (!hasSpecs) return null;

  return {
    description: specSource.description.trim() || null,
    attributes: null,
    quality_standards: null,
    reference_media_urls: cleanMediaUrls.length > 0 ? cleanMediaUrls : null,
    packaging_instructions: null,
  };
}

function createSampleWavBlob() {
  const sampleRate = 8000;
  const numSamples = Math.floor(sampleRate * 0.6);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);
  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    const amp = Math.sin(2 * Math.PI * 440 * t) * Math.exp(-3 * t) * 0.25;
    view.setInt16(44 + i * 2, Math.floor(amp * 32767), true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function OrderComposer({
  draftOrder,
  onUpdateDraftOrder,
  draftSpecs,
  onUpdateDraftSpecs,
  mediaAttachments,
  onUpdateMediaAttachments,
  onRegisterObjectUrl,
  onRevokeObjectUrl,
  nextOrderCode = 'ORD-105',
  activeOrderCode = null,
  onPlaceOrder,
  onSpecificationsLiveChange,
  isSubmittingOrder = false,
}) {
  const {
    title,
    category,
    quantity,
    targetDeadline,
    sampleRequired,
    requiresInPersonSample,
    targetMaxUnitPrice,
    deliveryCityIdx,
  } = draftOrder;

  const {
    description,
    bhashiniSimulatedTag,
  } = draftSpecs;

  const [showOptionalSpecs, setShowOptionalSpecs] = useState(
    Boolean(description.trim() || mediaAttachments.length > 0)
  );

  // Speech-to-Text transient UI state
  const [speechLang, setSpeechLang] = useState('en-IN');
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [speechNotice, setSpeechNotice] = useState('');
  const recognitionRef = useRef(null);

  // Audio recording + media validation transient state
  const [mediaError, setMediaError] = useState('');
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [audioRecordError, setAudioRecordError] = useState('');

  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const recordTimerRef = useRef(null);
  const onSpecsLiveChangeRef = useRef(onSpecificationsLiveChange);
  const attachmentFilesRef = useRef(new Map());
  const [isSyncingUploads, setIsSyncingUploads] = useState(false);

  useEffect(() => {
    onSpecsLiveChangeRef.current = onSpecificationsLiveChange;
  }, [onSpecificationsLiveChange]);

  // Cleanup active speech recognition / MediaRecorder if user navigates away from Step 1
  // (Blob preview URLs are managed by App.jsx so previews survive Step 1 <-> Step 2 navigation.)
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Keep App.jsx live specs synced when an order is already active
  useEffect(() => {
    if (!activeOrderCode || !onSpecsLiveChangeRef.current) return;
    onSpecsLiveChangeRef.current(
      buildCleanSpecifications(draftSpecs, mediaAttachments, activeOrderCode)
    );
  }, [draftSpecs, mediaAttachments, activeOrderCode]);

  const uploadMediaAttachmentAsync = async (attachmentId, fileOrBlob, filename, mimeType) => {
    const fileObj =
      typeof File !== 'undefined' && fileOrBlob instanceof File
        ? fileOrBlob
        : new File([fileOrBlob], filename, { type: mimeType || fileOrBlob?.type || 'application/octet-stream' });
    attachmentFilesRef.current.set(attachmentId, fileObj);

    try {
      const uploaded = await uploadBuyerMedia(fileObj);
      if (uploaded?.url) {
        onUpdateMediaAttachments((prev) =>
          prev.map((m) =>
            m.id === attachmentId
              ? { ...m, remoteUrl: uploaded.url, uploadStatus: 'uploaded', uploadError: '' }
              : m
          )
        );
      }
      return uploaded?.url || null;
    } catch (err) {
      const msg = err?.message || 'Upload failed';
      onUpdateMediaAttachments((prev) =>
        prev.map((m) =>
          m.id === attachmentId
            ? { ...m, uploadStatus: 'error', uploadError: msg }
            : m
        )
      );
      return null;
    }
  };

  const setOrderField = (field, val) => {
    onUpdateDraftOrder((prev) => ({ ...prev, [field]: val }));
  };

  const setSpecField = (field, val) => {
    onUpdateDraftSpecs((prev) => ({ ...prev, [field]: val }));
  };

  const appendToDescription = (spokenChunk) => {
    const clean = spokenChunk.trim();
    if (!clean) return;
    onUpdateDraftSpecs((prev) => ({
      ...prev,
      description: prev.description.trim() ? `${prev.description.trim()} ${clean}` : clean,
    }));
  };

  const handleToggleSpeech = () => {
    setSpeechNotice('');
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      setInterimTranscript('');
      return;
    }

    const SpeechRecognitionCtor =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRecognitionCtor) {
      setSpeechNotice(
        'Web Speech API is not supported in this browser — click "Simulate Vernacular Voice-to-Text" below.'
      );
      return;
    }

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = speechLang;
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onresult = (event) => {
        let interim = '';
        let finalized = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const text = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalized += `${text} `;
          else interim += text;
        }
        if (finalized.trim()) {
          appendToDescription(finalized);
        }
        setInterimTranscript(interim.trim());
      };

      recognition.onerror = (err) => {
        setIsListening(false);
        setInterimTranscript('');
        if (err.error === 'not-allowed' || err.error === 'service-not-allowed') {
          setSpeechNotice(
            'Microphone permission denied — use "Simulate Vernacular Voice-to-Text" or allow mic access.'
          );
        } else {
          setSpeechNotice(
            `Speech recognition stopped (${err.error || 'unavailable'}) — use "Simulate Vernacular Voice-to-Text".`
          );
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript('');
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      setSpeechNotice(
        'Could not start microphone transcription — use "Simulate Vernacular Voice-to-Text".'
      );
    }
  };

  const handleSimulateVernacularSpeech = () => {
    const pool = SIMULATED_TRANSCRIPTS[category] || SIMULATED_TRANSCRIPTS.GARMENTS;
    const textToInsert =
      speechLang === 'en-IN'
        ? pool['en-IN']
        : `${pool[speechLang] || ''} [Translated: ${pool.englishGloss}]`.trim();
    onUpdateDraftSpecs((prev) => ({
      ...prev,
      description: prev.description.trim()
        ? `${prev.description.trim()} ${textToInsert}`
        : textToInsert,
      bhashiniSimulatedTag: true,
    }));
    setSpeechNotice('');
  };

  const stopAudioRecording = () => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingAudio(false);
  };

  const handleStartAudioRecording = async () => {
    setAudioRecordError('');
    if (
      typeof window === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof window.MediaRecorder === 'undefined'
    ) {
      setAudioRecordError(
        'Audio recording is unavailable in this browser — upload an audio file or load sample media.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const chunks = [];
      const recorder = new window.MediaRecorder(stream);
      let elapsed = 0;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        if (chunks.length > 0) {
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          const previewUrl = onRegisterObjectUrl(blob);
          const clipName = `voice-spec-${Date.now().toString().slice(-5)}.webm`;
          const attId = `aud-${Date.now()}`;
          onUpdateMediaAttachments((prev) => [
            ...prev,
            {
              id: attId,
              kind: 'audio',
              name: clipName,
              size: blob.size,
              mimeType: blob.type,
              previewUrl,
              durationSec: elapsed || 1,
              uploadStatus: 'uploading',
              remoteUrl: null,
              uploadError: '',
            },
          ]);
          uploadMediaAttachmentAsync(attId, blob, clipName, blob.type || 'audio/webm');
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingAudio(true);
      setRecordingSec(0);

      recordTimerRef.current = setInterval(() => {
        elapsed += 1;
        setRecordingSec(elapsed);
        if (elapsed >= MAX_AUDIO_RECORD_SEC) {
          stopAudioRecording();
        }
      }, 1000);
    } catch {
      setAudioRecordError(
        'Microphone access was blocked — you can upload an audio file (.m4a/.mp3/.wav) instead.'
      );
    }
  };

  const handleAudioFileUpload = (e) => {
    setAudioRecordError('');
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lower = file.name.toLowerCase();
    const validAudio =
      file.type.startsWith('audio/') ||
      ALLOWED_AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!validAudio) {
      setAudioRecordError('Unsupported audio format. Upload .m4a, .mp3, .wav, .ogg, or .webm.');
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      setAudioRecordError('Audio clip exceeds 10 MB limit.');
      return;
    }
    const previewUrl = onRegisterObjectUrl(file);
    const attId = nextAttachmentId('aud');
    const mimeType = file.type || 'audio/mpeg';
    onUpdateMediaAttachments((prev) => [
      ...prev,
      {
        id: attId,
        kind: 'audio',
        name: file.name,
        size: file.size,
        mimeType,
        previewUrl,
        uploadStatus: 'uploading',
        remoteUrl: null,
        uploadError: '',
      },
    ]);
    uploadMediaAttachmentAsync(attId, file, file.name, mimeType);
  };

  const handleReferenceFilesChange = (e) => {
    setMediaError('');
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    let currentImagePdfCount = mediaAttachments.filter(
      (m) => m.kind === 'image' || m.kind === 'pdf'
    ).length;
    let hasVideo = mediaAttachments.some((m) => m.kind === 'video');
    const errors = [];

    files.forEach((file) => {
      const lower = file.name.toLowerCase();
      const isVideo =
        ALLOWED_VIDEO_TYPES.has(file.type) || lower.endsWith('.mp4') || lower.endsWith('.webm');
      const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
      const isImage =
        file.type === 'image/jpeg' ||
        file.type === 'image/png' ||
        file.type === 'image/webp' ||
        lower.endsWith('.jpg') ||
        lower.endsWith('.jpeg') ||
        lower.endsWith('.png') ||
        lower.endsWith('.webp');

      if (isVideo) {
        if (hasVideo) {
          errors.push(`"${file.name}": only 1 short reference video is allowed.`);
          return;
        }
        if (file.size > MAX_VIDEO_BYTES) {
          errors.push(`"${file.name}": video exceeds 15 MB limit (${formatBytes(file.size)}).`);
          return;
        }
        hasVideo = true;
        const tempUrl = URL.createObjectURL(file);
        const videoEl = document.createElement('video');
        videoEl.preload = 'metadata';
        videoEl.onloadedmetadata = () => {
          const duration = videoEl.duration;
          if (!Number.isFinite(duration) || duration > MAX_VIDEO_DURATION_SEC) {
            URL.revokeObjectURL(tempUrl);
            setMediaError((prev) =>
              [
                prev,
                `"${file.name}" is ${Math.round(duration || 0)}s long — max 30s allowed so rural SHGs can play it on 2G/3G networks.`,
              ]
                .filter(Boolean)
                .join(' ')
            );
            return;
          }
          URL.revokeObjectURL(tempUrl);
          const registeredUrl = onRegisterObjectUrl(file);
          const vidId = `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const mimeType = file.type || 'video/mp4';
          onUpdateMediaAttachments((prev) => {
            if (prev.some((m) => m.kind === 'video')) {
              onRevokeObjectUrl(registeredUrl);
              return prev;
            }
            return [
              ...prev,
              {
                id: vidId,
                kind: 'video',
                name: file.name,
                size: file.size,
                mimeType,
                previewUrl: registeredUrl,
                durationSec: Math.round(duration),
                uploadStatus: 'uploading',
                remoteUrl: null,
                uploadError: '',
              },
            ];
          });
          uploadMediaAttachmentAsync(vidId, file, file.name, mimeType);
        };
        videoEl.onerror = () => {
          URL.revokeObjectURL(tempUrl);
          setMediaError(`Could not read video metadata for "${file.name}". Use MP4 or WebM.`);
        };
        videoEl.src = tempUrl;
        return;
      }

      if (!isImage && !isPdf && !ALLOWED_IMAGE_PDF_TYPES.has(file.type)) {
        errors.push(
          `"${file.name}": unsupported file type. Allowed: JPEG, PNG, WebP, PDF, MP4, WebM.`
        );
        return;
      }

      if (currentImagePdfCount >= MAX_IMAGE_PDF_COUNT) {
        errors.push(`"${file.name}": maximum ${MAX_IMAGE_PDF_COUNT} image/PDF files allowed.`);
        return;
      }

      if (file.size > MAX_IMAGE_PDF_BYTES) {
        errors.push(`"${file.name}": exceeds 5 MB limit (${formatBytes(file.size)}).`);
        return;
      }

      currentImagePdfCount += 1;
      const previewUrl = onRegisterObjectUrl(file);
      const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const mimeType = file.type || (isPdf ? 'application/pdf' : 'image/png');
      onUpdateMediaAttachments((prev) => [
        ...prev,
        {
          id: docId,
          kind: isPdf ? 'pdf' : 'image',
          name: file.name,
          size: file.size,
          mimeType,
          previewUrl,
          uploadStatus: 'uploading',
          remoteUrl: null,
          uploadError: '',
        },
      ]);
      uploadMediaAttachmentAsync(docId, file, file.name, mimeType);
    });

    if (errors.length > 0) {
      setMediaError(errors.join(' '));
    }
  };

  const handleRemoveAttachment = (id) => {
    attachmentFilesRef.current.delete(id);
    onUpdateMediaAttachments((prev) => {
      const target = prev.find((m) => m.id === id);
      if (target) onRevokeObjectUrl(target.previewUrl);
      return prev.filter((m) => m.id !== id);
    });
    setMediaError('');
  };

  const handleLoadSampleMedia = async () => {
    setMediaError('');
    setAudioRecordError('');
    const imgBlob = await createSamplePngBlob();
    const audioBlob = createSampleWavBlob();
    const imgUrl = onRegisterObjectUrl(imgBlob);
    const audioUrl = onRegisterObjectUrl(audioBlob);
    const imgId = nextAttachmentId('sample-img');
    const audId = nextAttachmentId('sample-aud');
    let addedImg = false;
    let addedAud = false;

    onUpdateMediaAttachments((prev) => {
      const next = [...prev];
      const imagePdfCount = next.filter((m) => m.kind === 'image' || m.kind === 'pdf').length;
      if (
        imagePdfCount < MAX_IMAGE_PDF_COUNT &&
        !next.some((m) => m.name === 'sample-swatch-reference.png')
      ) {
        addedImg = true;
        next.push({
          id: imgId,
          kind: 'image',
          name: 'sample-swatch-reference.png',
          size: imgBlob.size,
          mimeType: 'image/png',
          previewUrl: imgUrl,
          uploadStatus: 'uploading',
          remoteUrl: null,
          uploadError: '',
        });
      } else {
        onRevokeObjectUrl(imgUrl);
      }
      if (!next.some((m) => m.name === 'voice-spec-stitching-note.wav')) {
        addedAud = true;
        next.push({
          id: audId,
          kind: 'audio',
          name: 'voice-spec-stitching-note.wav',
          size: audioBlob.size,
          mimeType: 'audio/wav',
          previewUrl: audioUrl,
          durationSec: 1,
          uploadStatus: 'uploading',
          remoteUrl: null,
          uploadError: '',
        });
      } else {
        onRevokeObjectUrl(audioUrl);
      }
      return next;
    });

    if (addedImg) {
      uploadMediaAttachmentAsync(imgId, imgBlob, 'sample-swatch-reference.png', 'image/png');
    }
    if (addedAud) {
      uploadMediaAttachmentAsync(audId, audioBlob, 'voice-spec-stitching-note.wav', 'audio/wav');
    }
  };

  const applyTemplate = (tpl) => {
    const matchedCityIdx = tpl.deliveryCity
      ? CITY_COORDINATES.findIndex((c) => c.city === tpl.deliveryCity)
      : -1;
    onUpdateDraftOrder((prev) => ({
      ...prev,
      title: tpl.title,
      category: tpl.category,
      quantity: tpl.quantity,
      targetDeadline: addDaysIso(tpl.daysFromNow),
      sampleRequired: tpl.sample_required,
      targetMaxUnitPrice:
        tpl.target_max_unit_price !== '' ? String(tpl.target_max_unit_price) : '',
      ...(matchedCityIdx >= 0 ? { deliveryCityIdx: matchedCityIdx } : {}),
    }));
    const templateNotes = [
      tpl.description,
      tpl.attributes?.sizes ? `Sizes: ${tpl.attributes.sizes}.` : null,
      tpl.packaging_instructions,
    ]
      .filter(Boolean)
      .join(' ');
    onUpdateDraftSpecs({
      description: templateNotes,
      bhashiniSimulatedTag: false,
    });
    setShowOptionalSpecs(true);
  };

  const submitOrderWithMode = async (submitDirectly = false) => {
    if (!title.trim() || Number(quantity) <= 0 || !targetDeadline) return;

    const pendingToUpload = mediaAttachments.filter(
      (m) => !m.remoteUrl && attachmentFilesRef.current.has(m.id)
    );
    let finalMedia = mediaAttachments;
    if (pendingToUpload.length > 0) {
      setIsSyncingUploads(true);
      try {
        const uploadedEntries = await Promise.all(
          pendingToUpload.map(async (m) => {
            const url = await uploadMediaAttachmentAsync(
              m.id,
              attachmentFilesRef.current.get(m.id),
              m.name,
              m.mimeType
            );
            return [m.id, url];
          })
        );
        const urlMap = new Map(uploadedEntries);
        finalMedia = mediaAttachments.map((m) =>
          urlMap.get(m.id)
            ? { ...m, remoteUrl: urlMap.get(m.id), uploadStatus: 'uploaded', uploadError: '' }
            : m
        );
      } finally {
        setIsSyncingUploads(false);
      }
    }

    const deliveryCity = CITY_COORDINATES[deliveryCityIdx];
    const targetCode = activeOrderCode || nextOrderCode;
    const specifications = buildCleanSpecifications(draftSpecs, finalMedia, targetCode);

    await onPlaceOrder({
      order: {
        title: title.trim(),
        category,
        quantity: Number(quantity),
        target_deadline: targetDeadline,
        sample_required: sampleRequired,
        requires_in_person_sample: requiresInPersonSample,
        target_max_unit_price: targetMaxUnitPrice ? Number(targetMaxUnitPrice) : null,
      },
      deliveryGeo: deliveryCity,
      specifications,
      submitDirectly,
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitOrderWithMode(false);
  };

  const imagePdfAttachments = mediaAttachments.filter(
    (m) => m.kind === 'image' || m.kind === 'pdf'
  );
  const videoAttachment = mediaAttachments.find((m) => m.kind === 'video');
  const audioAttachments = mediaAttachments.filter((m) => m.kind === 'audio');
  const hasAnySpecs = Boolean(
    description.trim() ||
      mediaAttachments.length > 0
  );

  return (
    <div className="max-w-4xl mx-auto bg-white rounded-2xl border border-earth-200 shadow-sm overflow-hidden">
      {/* Slim Top Card Header + Scenarios */}
      <div className="px-6 py-4 bg-earth-50/70 border-b border-earth-200 flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Package className="w-5 h-5 text-forest-700" />
              Step 1: Order Details
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Describe your bulk requirement — our matching engine evaluates location, quality, cost, urgency &amp; scale.
            </p>
          </div>
          {activeOrderCode && (
            <span className="self-start sm:self-center text-[11px] font-mono font-semibold text-forest-800 bg-forest-50 border border-forest-200 px-2.5 py-1 rounded-full">
              Editing {activeOrderCode}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-earth-200/70">
          <span className="text-[11px] font-semibold text-slate-500 mr-1 flex items-center gap-1">
            <Wand2 className="w-3 h-3 text-saffron-600" /> Quick Scenarios:
          </span>
          {ORDER_TEMPLATES.map((tpl) => (
            <button
              key={tpl.label}
              type="button"
              onClick={() => applyTemplate(tpl)}
              className="px-2.5 py-1 rounded-lg bg-white border border-earth-200 hover:border-saffron-400 hover:bg-saffron-50/50 text-[11px] font-medium text-slate-700 transition"
            >
              {tpl.label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="p-6 space-y-5">
        {/* Core Order Fields */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-6">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Order Title *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setOrderField('title', e.target.value)}
              placeholder="e.g., 1,500 Handloom Cotton Tote Bags"
              className="w-full px-3.5 py-2.5 rounded-xl border border-earth-300 text-sm focus:border-forest-600 focus:ring-2 focus:ring-forest-600/10 focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Category *
            </label>
            <select
              value={category}
              onChange={(e) => setOrderField('category', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-earth-300 bg-white text-sm font-medium focus:border-forest-600 focus:outline-none"
            >
              <option value="GARMENTS">GARMENTS</option>
              <option value="FOOD">FOOD</option>
              <option value="HANDICRAFTS">HANDICRAFTS</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Quantity (Units) *
            </label>
            <input
              type="number"
              min={1}
              required
              value={quantity}
              onChange={(e) => setOrderField('quantity', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-earth-300 text-sm tabular-nums focus:border-forest-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-forest-700" />
              Target Delivery Deadline *
            </label>
            <input
              type="date"
              required
              min={addDaysIso(2)}
              value={targetDeadline}
              onChange={(e) => setOrderField('targetDeadline', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-earth-300 text-sm tabular-nums focus:border-forest-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <IndianRupee className="w-3.5 h-3.5 text-forest-700" />
              Max Unit Price <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <input
              type="number"
              min={1}
              value={targetMaxUnitPrice}
              onChange={(e) => setOrderField('targetMaxUnitPrice', e.target.value)}
              placeholder="No strict ceiling"
              className="w-full px-3.5 py-2.5 rounded-xl border border-earth-300 text-sm tabular-nums focus:border-forest-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-forest-700" />
              Delivery Destination
            </label>
            <select
              value={deliveryCityIdx}
              onChange={(e) => setOrderField('deliveryCityIdx', Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-earth-300 bg-white text-sm focus:border-forest-600 focus:outline-none"
            >
              {CITY_COORDINATES.map((c, idx) => (
                <option key={c.city} value={idx}>
                  {c.city}, {c.state}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col justify-center gap-2 pt-1">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={sampleRequired}
                onChange={(e) => setOrderField('sampleRequired', e.target.checked)}
                className="rounded border-earth-300 text-forest-700"
              />
              Pre-escrow sample gate
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={requiresInPersonSample}
                onChange={(e) => setOrderField('requiresInPersonSample', e.target.checked)}
                className="rounded border-earth-300 text-forest-700"
              />
              In-person sample check
            </label>
          </div>
        </div>

        {/* Optional 0-or-1 order_specifications collapsible */}
        <div className="rounded-xl border border-earth-200 bg-earth-50/40">
          <button
            type="button"
            onClick={() => setShowOptionalSpecs((s) => !s)}
            className="w-full px-4 py-3 flex items-center justify-between text-left"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-800">
                + Add Optional Specifications, Voice Note, or Photos/Video
              </span>
              {hasAnySpecs && (
                <span className="px-2 py-0.5 rounded-full bg-forest-100 text-forest-900 text-[10px] font-semibold">
                  Specs added
                </span>
              )}
            </div>
            {showOptionalSpecs ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
            )}
          </button>

          {showOptionalSpecs && (
            <div className="px-4 pb-4 pt-3 border-t border-earth-200/70 space-y-4">
              {/* Type-or-Speak Description */}
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-[11px] font-semibold text-slate-700">
                      Specification Description (Type or Speak)
                    </label>
                    {bhashiniSimulatedTag && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-800">
                        <Languages className="w-3 h-3" />
                        Transcribed &amp; translated via Bhashini (simulated)
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Speech recognition language"
                      value={speechLang}
                      onChange={(e) => setSpeechLang(e.target.value)}
                      disabled={isListening}
                      className="px-2.5 py-1.5 rounded-lg border border-earth-300 bg-white text-[11px] font-medium text-slate-700 focus:outline-none"
                    >
                      {SPEECH_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={handleToggleSpeech}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                        isListening
                          ? 'bg-red-600 hover:bg-red-700 text-white border-red-600'
                          : 'bg-forest-700 hover:bg-forest-800 text-white border-forest-700'
                      }`}
                    >
                      {isListening ? (
                        <>
                          <MicOff className="w-3.5 h-3.5" />
                          Stop Listening
                        </>
                      ) : (
                        <>
                          <Mic className="w-3.5 h-3.5" />
                          Speak Spec
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {isListening && (
                  <div className="rounded-lg bg-forest-50 border border-forest-200 px-3 py-2 flex items-center gap-2 text-xs text-forest-900">
                    <Radio className="w-3.5 h-3.5 text-red-600 animate-pulse shrink-0" />
                    <span className="font-semibold">Listening ({speechLang})…</span>
                    <span className="text-slate-600 italic truncate">
                      {interimTranscript || 'Speak clearly about GSM, fabric, shelf life, or packaging…'}
                    </span>
                  </div>
                )}

                {speechNotice && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-[11px] text-amber-900 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>{speechNotice}</span>
                  </div>
                )}

                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setSpecField('description', e.target.value)}
                  placeholder="Type or speak product details — e.g., 180 GSM organic cotton, double-stitched seams, 45 days shelf life, gift box finish..."
                  className="w-full px-3 py-2 rounded-lg border border-earth-300 bg-white text-xs focus:border-forest-600 focus:outline-none"
                />

                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">
                    Review or edit numbers, GSM, and sizes anytime.
                  </span>
                  <button
                    type="button"
                    onClick={handleSimulateVernacularSpeech}
                    className="font-medium text-saffron-700 hover:text-saffron-800 hover:underline"
                  >
                    Simulate Vernacular Voice-to-Text
                  </button>
                </div>
              </div>

              {/* Optional Audio Clip Recording + Upload Fallback */}
              <div className="rounded-xl bg-white border border-earth-200 p-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      Optional Voice Note for SHG Reference
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Audio clip will be translated to SHG local language (Bhashini).
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!isRecordingAudio ? (
                      <button
                        type="button"
                        onClick={handleStartAudioRecording}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-forest-300 bg-forest-50 hover:bg-forest-100 text-xs font-semibold text-forest-800 transition"
                      >
                        <Mic className="w-3.5 h-3.5 text-saffron-600" />
                        Also record audio clip for SHG reference (max 60s)
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={stopAudioRecording}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold tabular-nums"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        Stop Recording ({formatDuration(recordingSec)} / 01:00)
                      </button>
                    )}

                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-earth-300 bg-white hover:bg-earth-50 text-xs font-semibold text-slate-700 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-slate-600" />
                      Upload Audio
                      <input
                        type="file"
                        accept="audio/*,.m4a,.mp3,.wav,.ogg,.webm"
                        onChange={handleAudioFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {audioRecordError && (
                  <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-1.5 text-[11px] text-red-800 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    <span>{audioRecordError}</span>
                  </div>
                )}

                {audioAttachments.length > 0 && (
                  <div className="space-y-2 pt-1">
                    {audioAttachments.map((aud) => (
                      <div
                        key={aud.id}
                        className="rounded-lg bg-forest-50/60 border border-forest-200 p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="text-xs font-semibold text-slate-800 truncate">
                            {aud.name}{' '}
                            <span className="font-normal text-slate-500">
                              ({formatBytes(aud.size)}
                              {aud.durationSec ? ` • ${formatDuration(aud.durationSec)}` : ''})
                            </span>
                          </div>
                          <div className="text-[11px] text-forest-800 font-medium flex flex-wrap items-center gap-2">
                            <span>Audio clip will be translated to SHG local language (Bhashini)</span>
                            {aud.uploadStatus === 'uploading' && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                                <Loader2 className="w-2.5 h-2.5 animate-spin" /> Uploading...
                              </span>
                            )}
                            {aud.remoteUrl && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded">
                                <CheckCircle2 className="w-2.5 h-2.5" /> Cloud Saved
                              </span>
                            )}
                            {aud.uploadStatus === 'error' && (
                              <span className="text-[10px] text-red-700 bg-red-50 px-1.5 py-0.5 rounded">
                                {aud.uploadError || 'Upload failed'}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <audio controls src={aud.previewUrl} className="h-8 max-w-[220px]" />
                          <button
                            type="button"
                            onClick={() => handleRemoveAttachment(aud.id)}
                            title="Remove audio clip"
                            className="p-1.5 rounded-lg hover:bg-red-100 text-slate-500 hover:text-red-700"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Reference Media (Photos, PDFs, Short Video) */}
              <div className="rounded-xl bg-white border border-earth-200 p-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      Reference Media (Photos, PDFs, Short Video)
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Up to 5 images/PDFs (JPEG, PNG, WebP, PDF; max 5 MB each) + 1 short video (MP4/WebM; max 15 MB &amp; 30s).
                    </p>
                    <p className="text-[11px] text-forest-800 font-medium mt-0.5">
                      Keep videos under 30s so rural SHGs can play them smoothly on 2G/3G networks.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={handleLoadSampleMedia}
                      className="text-[11px] font-medium text-saffron-700 hover:text-saffron-800 hover:underline"
                    >
                      Load Sample Reference Media
                    </button>

                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold cursor-pointer transition">
                      <Upload className="w-3.5 h-3.5" />
                      Upload Files
                      <input
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp,application/pdf,video/mp4,video/webm,.jpg,.jpeg,.png,.webp,.pdf,.mp4,.webm"
                        onChange={handleReferenceFilesChange}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {mediaError && (
                  <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{mediaError}</span>
                  </div>
                )}

                {imagePdfAttachments.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {imagePdfAttachments.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-earth-200 bg-earth-50/50 p-2 flex items-center gap-2.5"
                      >
                        {item.kind === 'image' ? (
                          <img
                            src={item.previewUrl}
                            alt={item.name}
                            className="w-12 h-12 rounded-md object-cover border border-earth-200 shrink-0 bg-white"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-md bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                            <FileText className="w-5 h-5 text-amber-700" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-800 truncate flex items-center gap-1">
                            {item.kind === 'image' && (
                              <ImageIcon className="w-3 h-3 text-forest-700 shrink-0" />
                            )}
                            <span className="truncate">{item.name}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums flex items-center gap-1.5 flex-wrap">
                            <span>
                              {item.kind.toUpperCase()} • {formatBytes(item.size)}
                            </span>
                            {item.uploadStatus === 'uploading' && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded">
                                <Loader2 className="w-2.5 h-2.5 animate-spin" /> Uploading
                              </span>
                            )}
                            {item.remoteUrl && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded">
                                <CheckCircle2 className="w-2.5 h-2.5" /> Uploaded
                              </span>
                            )}
                            {item.uploadStatus === 'error' && (
                              <span className="text-[10px] font-semibold text-red-700 bg-red-50 px-1.5 py-0.5 rounded">
                                {item.uploadError || 'Upload failed'}
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveAttachment(item.id)}
                          title="Remove file"
                          className="p-1 rounded-lg hover:bg-red-100 text-slate-500 hover:text-red-700 shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {videoAttachment && (
                  <div className="rounded-lg border border-earth-200 bg-earth-50/50 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Film className="w-4 h-4 text-forest-700 shrink-0" />
                        <span className="text-xs font-semibold text-slate-800 truncate">
                          {videoAttachment.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-forest-100 text-forest-900 text-[10px] font-bold tabular-nums">
                          {videoAttachment.durationSec}s
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {formatBytes(videoAttachment.size)}
                        </span>
                        {videoAttachment.uploadStatus === 'uploading' && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                            <Loader2 className="w-2.5 h-2.5 animate-spin" /> Uploading
                          </span>
                        )}
                        {videoAttachment.remoteUrl && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                            <CheckCircle2 className="w-2.5 h-2.5" /> Uploaded
                          </span>
                        )}
                        {videoAttachment.uploadStatus === 'error' && (
                          <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-semibold">
                            {videoAttachment.uploadError || 'Upload failed'}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(videoAttachment.id)}
                        title="Remove video"
                        className="p-1 rounded-lg hover:bg-red-100 text-slate-500 hover:text-red-700"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <video
                      controls
                      src={videoAttachment.previewUrl}
                      className="w-full max-h-56 rounded-lg bg-black"
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
          <div className="text-xs text-slate-500">
            {mediaAttachments.some((m) => m.uploadStatus === 'uploading') || isSyncingUploads ? (
              <span className="inline-flex items-center gap-1.5 text-forest-800 font-medium">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading media to Supabase Storage...
              </span>
            ) : (
              <>
                Optional specifications remain{' '}
                <code className="font-mono bg-earth-100 px-1 rounded">null</code> if left blank.
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {!activeOrderCode && (
              <button
                type="button"
                disabled={isSubmittingOrder || isSyncingUploads}
                onClick={() => submitOrderWithMode(true)}
                className="px-4 py-3 rounded-xl border border-forest-700 text-forest-800 hover:bg-forest-50 disabled:opacity-60 font-semibold text-sm flex items-center justify-center gap-2 transition"
              >
                {isSubmittingOrder ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : null}
                Submit Order &amp; Request Quote
              </button>
            )}
            <button
              type="submit"
              disabled={isSubmittingOrder || isSyncingUploads}
              className="px-6 py-3 rounded-xl bg-saffron-600 hover:bg-saffron-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition"
            >
              {isSubmittingOrder ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Matching...
                </>
              ) : (
                <>
                  Find Matching SHGs
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
