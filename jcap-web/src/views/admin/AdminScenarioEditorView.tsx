import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { scenarioService } from '../../services/scenarioService';
import type { KnowledgeSearchItem } from '../../types/scenarioDetails';
import {
  ScenarioKnowledgePicker,
  reorderKnowledgeList,
  mergePickedVocabularies,
  mergePickedGrammars,
} from '../../components/admin/ScenarioKnowledgePicker';
import { Button, Icon } from '../../components/jcap';

export interface MissionItem {
  id?: number;
  content: string;
  order: number;
  intent?: string;
  target?: string;
  conditions?: string[];
}

export interface VocabularyItem {
  id?: number;
  vocabularyId?: number;
  word: string;
  reading?: string;
  meaning: string;
}

export interface GrammarItem {
  id?: number;
  grammarId?: number;
  pattern: string;
  meaning: string;
  exampleSentence?: string;
}

export interface LevelConfigState {
  jlptLevel: 'N5' | 'N4' | 'N3';
  enabled: boolean;
  title: string;
  description: string;
  aiPersona: string;
  creditCost: number;
  status: string;
  missions: MissionItem[];
  targetVocabularies: VocabularyItem[];
  targetGrammars: GrammarItem[];
  isExpanded: boolean;
  isAiGenerating?: boolean;
}

// Giới hạn độ dài Vai AI (khớp cột DB ScenarioLevelConfiguration.AiPersona = 100 ký tự)
const AI_PERSONA_MAX_LENGTH = 100;

interface ScenarioFormData {
  title: string;
  description: string;
  scenarioCode: string;
  thumbnail: string;
  isActive: boolean;
  levels: Record<'N5' | 'N4' | 'N3', LevelConfigState>;
}

// Khởi tạo các hàng trống (hiển thị placeholder như hình 2, không tự động điền sẵn văn bản mẫu)
const createDefaultLevelsState = (): Record<'N5' | 'N4' | 'N3', LevelConfigState> => ({
  N5: {
    jlptLevel: 'N5',
    enabled: false,
    title: '',
    description: '',
    aiPersona: '',
    creditCost: 5,
    status: 'Published',
    missions: [
      { order: 1, content: '', intent: 'CompleteMission', target: '' },
      { order: 2, content: '', intent: 'CompleteMission', target: '' },
      { order: 3, content: '', intent: 'CompleteMission', target: '' },
    ],
    targetVocabularies: [],
    targetGrammars: [],
    isExpanded: false,
  },
  N4: {
    jlptLevel: 'N4',
    enabled: false,
    title: '',
    description: '',
    aiPersona: '',
    creditCost: 5,
    status: 'Published',
    missions: [
      { order: 1, content: '', intent: 'CompleteMission', target: '' },
      { order: 2, content: '', intent: 'CompleteMission', target: '' },
      { order: 3, content: '', intent: 'CompleteMission', target: '' },
    ],
    targetVocabularies: [],
    targetGrammars: [],
    isExpanded: false,
  },
  N3: {
    jlptLevel: 'N3',
    enabled: false,
    title: '',
    description: '',
    aiPersona: '',
    creditCost: 5,
    status: 'Published',
    missions: [
      { order: 1, content: '', intent: 'CompleteMission', target: '' },
      { order: 2, content: '', intent: 'CompleteMission', target: '' },
      { order: 3, content: '', intent: 'CompleteMission', target: '' },
    ],
    targetVocabularies: [],
    targetGrammars: [],
    isExpanded: false,
  },
});

export const AdminScenarioEditorView: React.FC = () => {
  const navigate = useNavigate();
  const { id: paramId } = useParams<{ id?: string }>();
  const location = useLocation();

  // Xác định ID kịch bản (nếu là trang edit)
  const stateScenarioId = (location.state as { scenarioId?: number } | null)?.scenarioId;
  const scenarioId = paramId ? parseInt(paramId, 10) : (stateScenarioId || null);
  const isEditMode = Boolean(scenarioId && scenarioId > 0);

  const [isLoading, setIsLoading] = useState<boolean>(isEditMode);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setErrorState] = useState<string | null>(null);
  const [isErrorFadingOut, setIsErrorFadingOut] = useState<boolean>(false);
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);

  const scrollToErrorTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });

    const scrollParent = editorContainerRef.current?.closest('.jx-page, main');
    if (scrollParent instanceof HTMLElement) {
      scrollParent.scrollTo({ top: 0, behavior: 'smooth' });
    }

    requestAnimationFrame(() => {
      if (errorBannerRef.current) {
        errorBannerRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        editorContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }, []);

  // Hiển thị thông báo lỗi, cuộn lên đầu và tính lại thời gian từ 0s (kể cả khi bấm liên tục/spam)
  const setError = useCallback((msg: string | null) => {
    // Hủy các timer đang chạy trước đó
    if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
    if (clearTimerRef.current) clearTimeout(clearTimerRef.current);

    if (!msg) {
      setErrorState(null);
      setIsErrorFadingOut(false);
      return;
    }

    // Luôn reset ngay lập tức trạng thái làm mờ về false (hiển thị rõ ràng 100%)
    setIsErrorFadingOut(false);
    setErrorState(msg);
    scrollToErrorTop();

    // Tính lại từ 0s: sau 5s bắt đầu mờ dần, sau 5.5s xóa hoàn toàn
    fadeTimerRef.current = setTimeout(() => {
      setIsErrorFadingOut(true);
    }, 5000);

    clearTimerRef.current = setTimeout(() => {
      setErrorState(null);
      setIsErrorFadingOut(false);
    }, 5500);
  }, [scrollToErrorTop]);

  // Dọn dẹp timer khi component unmount
  useEffect(() => {
    return () => {
      if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
      if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
    };
  }, []);

  // Tab chọn cấu hình level (dạng radio tabs N5, N4, N3)
  const [activeLevelTab, setActiveLevelTab] = useState<'N5' | 'N4' | 'N3'>('N5');

  // Modal xác nhận hủy bỏ / rời khỏi trang
  const [isCancelModalOpen, setIsCancelModalOpen] = useState<boolean>(false);
  const editorContainerRef = useRef<HTMLDivElement>(null);
  const pendingNavRef = useRef<string | (() => void) | null>(null);
  const isSubmittingRef = useRef<boolean>(false);
  const allowNavigationRef = useRef<boolean>(false);
  const isCancelModalOpenRef = useRef<boolean>(false);
  isSubmittingRef.current = isSubmitting;
  isCancelModalOpenRef.current = isCancelModalOpen;

  // Chặn điều hướng ngoài ý muốn (Sidebar, Header, Logo, Browser Back, Reload...) khi đang ở trang soạn thảo
  useEffect(() => {
    const handleCaptureClick = (e: MouseEvent) => {
      if (isSubmittingRef.current || allowNavigationRef.current) return;
      if (isCancelModalOpenRef.current) return;

      const target = e.target as HTMLElement | null;
      if (!target) return;

      // Nếu click bên trong vùng soạn thảo (form, các nút hủy, nút lưu,...) thì cho phép bình thường
      if (editorContainerRef.current && editorContainerRef.current.contains(target)) {
        return;
      }

      // Nếu click vào thẻ link hoặc button ở ngoài vùng soạn thảo (Sidebar, Header, Đăng xuất...)
      const anchor = target.closest('a');
      const button = target.closest('button');

      if (anchor) {
        const href = anchor.getAttribute('href');
        if (href && href !== '#' && !href.startsWith('javascript:')) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          pendingNavRef.current = href;
          setIsCancelModalOpen(true);
          return;
        }
      }

      if (button) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        pendingNavRef.current = () => {
          button.click();
        };
        setIsCancelModalOpen(true);
        return;
      }
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isSubmittingRef.current || allowNavigationRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };

    // Push state để chặn người dùng ấn nút Back của trình duyệt
    window.history.pushState({ editorActive: true }, '', window.location.href);

    const handlePopState = () => {
      if (isSubmittingRef.current || allowNavigationRef.current) return;

      // Giữ lại URL hiện tại
      window.history.pushState({ editorActive: true }, '', window.location.href);

      pendingNavRef.current = () => {
        allowNavigationRef.current = true;
        window.removeEventListener('popstate', handlePopState);
        window.removeEventListener('beforeunload', handleBeforeUnload);
        // Lùi 2 bước: qua entry pushState vừa giữ lại và qua chính trang Editor để về trang trước ngay
        if (window.history.length > 2) {
          window.history.go(-2);
        } else {
          navigate('/admin/scenarios', { replace: true });
        }
      };
      setIsCancelModalOpen(true);
    };

    document.addEventListener('click', handleCaptureClick, true);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('popstate', handlePopState);

    return () => {
      document.removeEventListener('click', handleCaptureClick, true);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  // Chế độ chọn ảnh (Thumbnail): 'local' (tải từ máy), 'url' (nhập link)
  const [imageSourceMode, setImageSourceMode] = useState<'local' | 'url'>('local');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Drag & drop state for mission reordering - chỉ kích hoạt khi người dùng kéo từ biểu tượng handle ⋮⋮
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [draggedMissionIndex, setDraggedMissionIndex] = useState<{ lvl: 'N5' | 'N4' | 'N3'; index: number } | null>(null);

  // Lắng nghe mouseup toàn cục để reset trạng thái kéo nếu chuột được nhả ở ngoài vùng
  useEffect(() => {
    const handleGlobalMouseUp = () => setActiveDragId(null);
    window.addEventListener('mouseup', handleGlobalMouseUp);
    return () => window.removeEventListener('mouseup', handleGlobalMouseUp);
  }, []);

  const [formData, setFormData] = useState<ScenarioFormData>({
    title: '',
    description: '',
    scenarioCode: '',
    thumbnail: '',
    isActive: true,
    levels: createDefaultLevelsState(),
  });

  const [predictedId, setPredictedId] = useState<number | null>(null);

  // Khi ở chế độ tạo mới (New), tải danh sách kịch bản để tự động sinh mã kế tiếp (ví dụ SCN_4)
  useEffect(() => {
    if (isEditMode) return;

    let isMounted = true;
    const fetchNextScenarioId = async () => {
      try {
        const res = await scenarioService.getAdminScenarios();
        if (isMounted && res.success && res.data) {
          const maxId = res.data.length > 0 ? Math.max(...res.data.map((s) => s.id)) : 0;
          const next = maxId + 1;
          setPredictedId(next);
          setFormData((prev) => ({ ...prev, scenarioCode: `SCN_${next}` }));
        } else if (isMounted) {
          setPredictedId(1);
          setFormData((prev) => ({ ...prev, scenarioCode: 'SCN_1' }));
        }
      } catch {
        if (isMounted) {
          setPredictedId(1);
          setFormData((prev) => ({ ...prev, scenarioCode: 'SCN_1' }));
        }
      }
    };

    fetchNextScenarioId();
    return () => {
      isMounted = false;
    };
  }, [isEditMode]);

  const currentScenarioId = isEditMode ? scenarioId : (predictedId ?? 1);
  const currentScenarioCode = formData.scenarioCode || (isEditMode && scenarioId ? `SCN_${scenarioId}` : (predictedId ? `SCN_${predictedId}` : 'SCN_1'));

  // Tải chi tiết kịch bản khi vào chế độ Edit
  useEffect(() => {
    if (!isEditMode || !scenarioId) return;

    let isMounted = true;
    const fetchDetails = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await scenarioService.getAdminScenarioDetails(scenarioId);
        if (isMounted && res.success && res.data) {
          const full = res.data;
          const loadedLevels = createDefaultLevelsState();

          // Reset tất cả về disabled trước
          (['N5', 'N4', 'N3'] as const).forEach((lvl) => {
            loadedLevels[lvl].enabled = false;
          });

          full.levelConfigurations.forEach((lc) => {
            const lvl = lc.jlptLevel as 'N5' | 'N4' | 'N3';
            if (loadedLevels[lvl]) {
              const missionsList = (lc.missions || []).map((m, idx) => ({
                id: m.id,
                order: m.order || idx + 1,
                content: m.content || '',
                target: m.completionCriteria?.target || m.content || '',
                intent: m.completionCriteria?.intent || 'CompleteMission',
                conditions: m.completionCriteria?.conditions || [],
              }));
              const vocabsList = (lc.targetVocabularies || []).map((v) => ({
                id: v.id,
                vocabularyId: v.vocabularyId,
                word: v.word || '',
                reading: v.reading || '',
                meaning: v.meaning || '',
              }));
              const grammarsList = (lc.targetGrammars || []).map((g) => ({
                id: g.id,
                grammarId: g.grammarId,
                pattern: g.pattern || '',
                meaning: g.meaning || '',
                exampleSentence: g.exampleSentence || '',
              }));

              // Chỉ BẬT nếu cấp độ này thực sự có nội dung (nhiệm vụ, từ vựng, ngữ pháp hoặc vai AI)
              const hasRealContent =
                missionsList.some((m) => m.content.trim()) ||
                vocabsList.some((v) => v.word.trim()) ||
                grammarsList.some((g) => g.pattern.trim()) ||
                Boolean(lc.aiPersona?.trim());

              const isPublished = (lc.status || 'Published').toLowerCase() === 'published';

              loadedLevels[lvl] = {
                jlptLevel: lvl,
                enabled: isPublished && hasRealContent,
                title: lc.title || `${full.title} (${lvl})`,
                description: lc.description || `Cấu hình ${lvl} cho ${full.title}`,
                aiPersona: lc.aiPersona || '',
                creditCost: lc.creditCost || 5,
                status: lc.status || 'Published',
                missions: missionsList,
                targetVocabularies: vocabsList,
                targetGrammars: grammarsList,
                isExpanded: true,
                isAiGenerating: false,
              };
            }
          });

          setFormData({
            title: full.title,
            description: full.description,
            scenarioCode: full.scenarioCode || (full.id ? `SCN_${full.id}` : ''),
            thumbnail: full.thumbnail || '',
            isActive: full.isActive,
            levels: loadedLevels,
          });

          // Chọn tab level đầu tiên đang bật (ưu tiên N5, N4, N3), nếu không có cấp nào bật thì mặc định N5
          const firstEnabled = (['N5', 'N4', 'N3'] as const).find((lvl) => loadedLevels[lvl].enabled);
          setActiveLevelTab(firstEnabled || 'N5');

          // Xác định mode nguồn ảnh ban đầu
          if (full.thumbnail) {
            if (full.thumbnail.startsWith('data:image') || full.thumbnail.includes('res.cloudinary.com')) {
              setImageSourceMode('local');
            } else {
              setImageSourceMode('url');
            }
          }
        }
      } catch (err) {
        console.error('Lỗi khi tải chi tiết kịch bản:', err);
        if (isMounted) setError('Không thể tải thông tin chi tiết kịch bản.');
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchDetails();
    return () => {
      isMounted = false;
    };
  }, [isEditMode, scenarioId]);

  // Xử lý chọn ảnh từ máy và tải trực tiếp lên Cloudinary
  const handleLocalImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Giới hạn 5MB
    if (file.size > 5 * 1024 * 1024) {
      setError('Dung lượng hình ảnh không được vượt quá 5MB.');
      return;
    }

    setIsUploadingImage(true);
    setError(null);
    try {
      const res = await scenarioService.uploadThumbnail(file);
      if (res.success && res.data) {
        setFormData((prev) => ({ ...prev, thumbnail: res.data! }));
      } else {
        setError(res.message || 'Không thể tải ảnh lên Cloudinary.');
      }
    } catch {
      setError('Đã xảy ra lỗi khi tải ảnh lên đám mây.');
    } finally {
      setIsUploadingImage(false);
    }
  };

  // Xóa ảnh đại diện
  const handleClearImage = () => {
    setFormData((prev) => ({ ...prev, thumbnail: '' }));
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleToggleLevel = (lvl: 'N5' | 'N4' | 'N3') => {
    setFormData((prev) => {
      const current = prev.levels[lvl].enabled;
      const willBeEnabled = !current;
      const currentLvl = prev.levels[lvl];

      // Khi bật lên, nếu danh sách nhiệm vụ/từ vựng/ngữ pháp đang trống, khởi tạo 1 dòng trống để nhập
      let nextMissions = currentLvl.missions;
      if (willBeEnabled && nextMissions.length === 0) {
        nextMissions = [{ order: 1, content: '', intent: 'CompleteMission', target: '' }];
      }
      const nextVocabs = currentLvl.targetVocabularies;
      const nextGrammars = currentLvl.targetGrammars;

      return {
        ...prev,
        levels: {
          ...prev.levels,
          [lvl]: {
            ...currentLvl,
            enabled: willBeEnabled,
            isExpanded: willBeEnabled,
            missions: nextMissions,
            targetVocabularies: nextVocabs,
            targetGrammars: nextGrammars,
          },
        },
      };
    });
  };

  const handleToggleExpand = (lvl: 'N5' | 'N4' | 'N3') => {
    setFormData((prev) => ({
      ...prev,
      levels: {
        ...prev.levels,
        [lvl]: { ...prev.levels[lvl], isExpanded: !prev.levels[lvl].isExpanded },
      },
    }));
  };

  // AI Generate Level Content
  const handleGenerateAiContent = async (lvl: 'N5' | 'N4' | 'N3') => {
    if (!formData.title.trim()) {
      setError('Vui lòng nhập Tiêu đề kịch bản trước khi tạo nội dung AI.');
      return;
    }

    setFormData((prev) => ({
      ...prev,
      levels: {
        ...prev.levels,
        [lvl]: { ...prev.levels[lvl], isAiGenerating: true },
      },
    }));

    // Số lượng cần sinh = số dòng admin đang có (tối thiểu 3) → AI phải điền đủ toàn bộ
    const currentLvl = formData.levels[lvl];
    const missionCount = Math.max(3, currentLvl.missions.length);
    const vocabCount = Math.max(3, currentLvl.targetVocabularies.length);
    const grammarCount = Math.max(3, currentLvl.targetGrammars.length);

    // Gửi kèm các mục đã nhập để AI giữ ý, chỉnh câu chữ, sắp xếp lại và điền thêm
    const existingMissions = currentLvl.missions
      .filter((m) => m.content.trim())
      .map((m) => ({
        id: m.id,
        content: m.content.trim(),
        target: m.target?.trim() || '',
        intent: m.intent,
        conditions: m.conditions,
      }));
    const existingVocabularies = currentLvl.targetVocabularies
      .filter((v) => v.word.trim() && v.vocabularyId && v.vocabularyId > 0)
      .map((v) => ({ id: v.id, vocabularyId: v.vocabularyId, word: v.word.trim(), reading: v.reading?.trim() || '', meaning: v.meaning.trim() }));
    const existingGrammars = currentLvl.targetGrammars
      .filter((g) => g.pattern.trim() && g.grammarId && g.grammarId > 0)
      .map((g) => ({
        id: g.id,
        grammarId: g.grammarId,
        pattern: g.pattern.trim(),
        meaning: g.meaning.trim(),
        exampleSentence: g.exampleSentence?.trim() || '',
      }));

    try {
      const res = await scenarioService.generateLevelContent(
        formData.title.trim(),
        formData.description.trim(),
        lvl,
        missionCount,
        vocabCount,
        grammarCount,
        { missions: existingMissions, vocabularies: existingVocabularies, grammars: existingGrammars }
      );

      if (res.success && res.data) {
        const gen = res.data;
        type WithId = { id?: number | null };

        const genMissions: MissionItem[] = (gen.missions || [])
          .filter((m) => m.content?.trim())
          .slice(0, missionCount)
          .map((m, idx) => ({
            id: (m as WithId).id ?? undefined,
            order: idx + 1,
            content: m.content.trim(),
            target: m.target?.trim() || m.content.trim(),
            intent: m.intent || 'CompleteMission',
            conditions: m.conditions || [],
          }));
        const genVocabs: VocabularyItem[] = (gen.targetVocabularies || [])
          .filter((v) => v.vocabularyId && v.vocabularyId > 0 && v.word?.trim() && v.meaning?.trim())
          .slice(0, vocabCount)
          .map((v) => ({
            id: (v as WithId).id ?? undefined,
            vocabularyId: v.vocabularyId,
            word: v.word.trim(),
            reading: v.reading?.trim() || '',
            meaning: v.meaning.trim(),
          }));
        const genGrammars: GrammarItem[] = (gen.targetGrammars || [])
          .filter((g) => g.grammarId && g.grammarId > 0 && g.pattern?.trim() && g.meaning?.trim())
          .slice(0, grammarCount)
          .map((g) => ({
            id: (g as WithId).id ?? undefined,
            grammarId: g.grammarId,
            pattern: g.pattern.trim(),
            meaning: g.meaning.trim(),
            exampleSentence: g.exampleSentence?.trim() || '',
          }));

        // Ràng buộc: phải đủ số lượng nhiệm vụ và có dữ liệu kho hợp lệ
        if (
          genMissions.length < missionCount ||
          genVocabs.length === 0 ||
          genGrammars.length === 0
        ) {
          setError(
            `AI chưa sinh đủ nội dung (cần ${missionCount} nhiệm vụ, ${vocabCount} từ vựng, ${grammarCount} ngữ pháp). Vui lòng thử lại.`
          );
          return;
        }

        setFormData((prev) => {
          const prevLvl = prev.levels[lvl];
          return {
            ...prev,
            levels: {
              ...prev.levels,
              [lvl]: {
                ...prevLvl,
                aiPersona: (gen.aiPersona || prevLvl.aiPersona || 'Nhân viên cửa hàng / Đối tác giao tiếp')
                  .trim()
                  .slice(0, AI_PERSONA_MAX_LENGTH),
                missions: genMissions,
                targetVocabularies: genVocabs,
                targetGrammars: genGrammars,
                isExpanded: true,
                isAiGenerating: false,
              },
            },
          };
        });
      } else {
        setError(res.message || 'Không thể tạo nội dung AI.');
      }
    } catch (err) {
      console.error('Lỗi gọi API GenerateLevelContent:', err);
      setError('Lỗi kết nối khi gọi AI sinh nội dung.');
    } finally {
      setFormData((prev) => ({
        ...prev,
        levels: {
          ...prev.levels,
          [lvl]: { ...prev.levels[lvl], isAiGenerating: false },
        },
      }));
    }
  };

  // Add / remove / change missions
  const handleAddMission = (lvl: 'N5' | 'N4' | 'N3') => {
    setFormData((prev) => {
      const currentList = prev.levels[lvl].missions;
      const newOrder = currentList.length + 1;
      return {
        ...prev,
        levels: {
          ...prev.levels,
          [lvl]: {
            ...prev.levels[lvl],
            missions: [
              ...currentList,
              { order: newOrder, content: '', target: '', intent: 'CompleteMission' },
            ],
          },
        },
      };
    });
  };

  const handleRemoveMission = (lvl: 'N5' | 'N4' | 'N3', index: number) => {
    setFormData((prev) => {
      const updated = prev.levels[lvl].missions
        .filter((_, idx) => idx !== index)
        .map((m, idx) => ({ ...m, order: idx + 1 }));
      return {
        ...prev,
        levels: {
          ...prev.levels,
          [lvl]: { ...prev.levels[lvl], missions: updated },
        },
      };
    });
  };

  const handleMissionChange = (
    lvl: 'N5' | 'N4' | 'N3',
    index: number,
    field: keyof MissionItem,
    value: string
  ) => {
    setFormData((prev) => {
      const next = [...prev.levels[lvl].missions];
      next[index] = { ...next[index], [field]: value };
      if (field === 'content' && !next[index].target) {
        next[index].target = value;
      }
      return {
        ...prev,
        levels: {
          ...prev.levels,
          [lvl]: { ...prev.levels[lvl], missions: next },
        },
      };
    });
  };

  // Di chuyển thứ tự Mission (Up / Down)
  const handleMoveMission = (lvl: 'N5' | 'N4' | 'N3', index: number, direction: 'up' | 'down') => {
    setFormData((prev) => {
      const list = [...prev.levels[lvl].missions];
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= list.length) return prev;
      const temp = list[index];
      list[index] = list[targetIndex];
      list[targetIndex] = temp;
      const updated = list.map((m, idx) => ({ ...m, order: idx + 1 }));
      return {
        ...prev,
        levels: {
          ...prev.levels,
          [lvl]: { ...prev.levels[lvl], missions: updated },
        },
      };
    });
  };

  // Drag & drop Mission
  const handleMissionDragStart = (lvl: 'N5' | 'N4' | 'N3', index: number) => {
    setDraggedMissionIndex({ lvl, index });
  };

  const handleMissionDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleMissionDrop = (lvl: 'N5' | 'N4' | 'N3', dropIndex: number) => {
    if (!draggedMissionIndex || draggedMissionIndex.lvl !== lvl) return;
    const fromIndex = draggedMissionIndex.index;
    if (fromIndex === dropIndex) return;

    setFormData((prev) => {
      const list = [...prev.levels[lvl].missions];
      const [moved] = list.splice(fromIndex, 1);
      list.splice(dropIndex, 0, moved);
      const updated = list.map((m, idx) => ({ ...m, order: idx + 1 }));
      return {
        ...prev,
        levels: {
          ...prev.levels,
          [lvl]: { ...prev.levels[lvl], missions: updated },
        },
      };
    });
    setDraggedMissionIndex(null);
  };

  // Add / remove / change vocabulary
  // Repository-backed Vocabularies & Grammars handlers
  const handlePickKnowledgeItems = (
    lvl: 'N5' | 'N4' | 'N3',
    type: 'vocab' | 'grammar',
    picked: KnowledgeSearchItem[]
  ) => {
    setFormData((prev) => {
      const lvlState = prev.levels[lvl];
      if (type === 'vocab') {
        const next = mergePickedVocabularies(lvlState.targetVocabularies, picked);
        if (next === lvlState.targetVocabularies) return prev;
        return { ...prev, levels: { ...prev.levels, [lvl]: { ...lvlState, targetVocabularies: next } } };
      }
      const next = mergePickedGrammars(lvlState.targetGrammars, picked);
      if (next === lvlState.targetGrammars) return prev;
      return { ...prev, levels: { ...prev.levels, [lvl]: { ...lvlState, targetGrammars: next } } };
    });
  };

  const handleRemoveVocab = (lvl: 'N5' | 'N4' | 'N3', index: number) => {
    setFormData((prev) => ({
      ...prev,
      levels: {
        ...prev.levels,
        [lvl]: {
          ...prev.levels[lvl],
          targetVocabularies: prev.levels[lvl].targetVocabularies.filter((_, idx) => idx !== index),
        },
      },
    }));
  };

  const handleRemoveGrammar = (lvl: 'N5' | 'N4' | 'N3', index: number) => {
    setFormData((prev) => ({
      ...prev,
      levels: {
        ...prev.levels,
        [lvl]: {
          ...prev.levels[lvl],
          targetGrammars: prev.levels[lvl].targetGrammars.filter((_, idx) => idx !== index),
        },
      },
    }));
  };

  const handleReorderKnowledge = (
    lvl: 'N5' | 'N4' | 'N3',
    type: 'vocab' | 'grammar',
    fromIndex: number,
    toIndex: number
  ) => {
    setFormData((prev) => {
      const lvlState = prev.levels[lvl];
      return {
        ...prev,
        levels: {
          ...prev.levels,
          [lvl]:
            type === 'vocab'
              ? { ...lvlState, targetVocabularies: reorderKnowledgeList(lvlState.targetVocabularies, fromIndex, toIndex) }
              : { ...lvlState, targetGrammars: reorderKnowledgeList(lvlState.targetGrammars, fromIndex, toIndex) },
        },
      };
    });
  };

  // Submit Handler
  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim() || !formData.description.trim()) {
      setError('Vui lòng điền đầy đủ Tiêu đề và Mô tả kịch bản.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const enabledLevels = (['N5', 'N4', 'N3'] as const)
      .map((lvl) => formData.levels[lvl])
      .filter((lvl) => lvl.enabled);

    if (enabledLevels.length === 0) {
      setError('Vui lòng chọn cấu hình ít nhất 1 trình độ JLPT (N5, N4 hoặc N3).');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // Kiểm tra tất cả các trường của các trình độ đang BẬT
    for (const lvl of enabledLevels) {
      if (!lvl.aiPersona.trim()) {
        setError(`Vui lòng nhập Vai nhân vật AI (AiPersona) cho trình độ JLPT ${lvl.jlptLevel} hoặc bấm "AI Gợi ý nội dung".`);
        setActiveLevelTab(lvl.jlptLevel);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (lvl.aiPersona.trim().length > AI_PERSONA_MAX_LENGTH) {
        setError(
          `Vai nhân vật AI của trình độ JLPT ${lvl.jlptLevel} quá dài (${lvl.aiPersona.trim().length}/${AI_PERSONA_MAX_LENGTH} ký tự). Vui lòng rút gọn nội dung.`
        );
        setActiveLevelTab(lvl.jlptLevel);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const validMissions = lvl.missions.filter((m) => m.content.trim());
      if (validMissions.length === 0) {
        setError(
          `Trình độ JLPT ${lvl.jlptLevel} đang BẬT nhưng chưa có nhiệm vụ nào. Vui lòng nhập nhiệm vụ, bấm "AI Gợi ý nội dung" hoặc gạt TẮT nếu chưa dùng.`
        );
        setActiveLevelTab(lvl.jlptLevel);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const validVocabs = lvl.targetVocabularies.filter(
        (v) => v.word.trim() && v.meaning.trim()
      );
      if (validVocabs.length === 0) {
        setError(
          `Trình độ JLPT ${lvl.jlptLevel} đang BẬT nhưng chưa có từ vựng trọng tâm nào. Vui lòng điền ít nhất 1 từ vựng từ Kho hoặc dùng "Gợi ý thông minh".`
        );
        setActiveLevelTab(lvl.jlptLevel);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const validGrammars = lvl.targetGrammars.filter(
        (g) => g.pattern.trim() && g.meaning.trim()
      );
      if (validGrammars.length === 0) {
        setError(
          `Trình độ JLPT ${lvl.jlptLevel} đang BẬT nhưng chưa có mẫu ngữ pháp trọng tâm nào. Vui lòng điền ít nhất 1 ngữ pháp từ Kho hoặc dùng "Gợi ý thông minh".`
        );
        setActiveLevelTab(lvl.jlptLevel);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
    }

    setIsSubmitting(true);
    setError(null);

    const levelConfigurations = enabledLevels.map((lvl) => ({
      jlptLevel: lvl.jlptLevel,
      title: lvl.title.trim() || `${formData.title.trim()} (${lvl.jlptLevel})`,
      description: lvl.description.trim() || `Cấu hình ${lvl.jlptLevel} cho ${formData.title.trim()}`,
      aiPersona: lvl.aiPersona.trim() || 'Nhân viên hỗ trợ / Hướng dẫn viên',
      creditCost: 0,
      status: 'Published',
      missions: lvl.missions
        .filter((m) => m.content.trim())
        .map((m, idx) => ({
          id: m.id,
          content: m.content.trim(),
          order: idx + 1,
          intent: m.intent || 'CompleteMission',
          target: m.target || m.content.trim(),
          conditions: m.conditions || [],
        })),
      targetVocabularies: lvl.targetVocabularies
        .filter((v) => v.word.trim() && v.meaning.trim())
        .map((v) => ({
          id: v.id,
          vocabularyId: v.vocabularyId && v.vocabularyId > 0 ? v.vocabularyId : undefined,
          word: v.word.trim(),
          reading: v.reading?.trim() || '',
          meaning: v.meaning.trim(),
        })),
      targetGrammars: lvl.targetGrammars
        .filter((g) => g.pattern.trim() && g.meaning.trim())
        .map((g) => ({
          id: g.id,
          grammarId: g.grammarId && g.grammarId > 0 ? g.grammarId : undefined,
          pattern: g.pattern.trim(),
          meaning: g.meaning.trim(),
          exampleSentence: g.exampleSentence?.trim() || '',
        })),
    }));

    if (isEditMode && scenarioId) {
      // UC-23 Update
      const res = await scenarioService.updateScenario(scenarioId, {
        title: formData.title.trim(),
        description: formData.description.trim(),
        scenarioCode: currentScenarioCode,
        thumbnail: formData.thumbnail.trim(),
        isActive: formData.isActive,
        levelConfigurations,
      });

      if (res.success) {
        navigate('/admin/scenarios', {
          state: { successMessage: `Cập nhật kịch bản "${formData.title}" thành công!` },
        });
      } else {
        setError(res.message || 'Lỗi cập nhật kịch bản.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setIsSubmitting(false);
      }
    } else {
      // UC-22 Add
      const res = await scenarioService.createScenario({
        title: formData.title.trim(),
        description: formData.description.trim(),
        scenarioCode: currentScenarioCode,
        thumbnail: formData.thumbnail.trim(),
        isActive: formData.isActive,
        levelConfigurations,
      });

      if (res.success) {
        navigate('/admin/scenarios', {
          state: { successMessage: `Thêm kịch bản mới "${formData.title}" thành công!` },
        });
      } else {
        setError(res.message || 'Lỗi khi tạo mới kịch bản.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setIsSubmitting(false);
      }
    }
  };

  const handleOpenCancelConfirmation = () => {
    pendingNavRef.current = '/admin/scenarios';
    setIsCancelModalOpen(true);
  };

  const handleConfirmCancel = () => {
    allowNavigationRef.current = true;
    setIsCancelModalOpen(false);
    const target = pendingNavRef.current;
    pendingNavRef.current = null;
    if (typeof target === 'string') {
      navigate(target);
    } else if (typeof target === 'function') {
      target();
    } else {
      navigate('/admin/scenarios');
    }
  };

  const handleDismissCancel = () => {
    setIsCancelModalOpen(false);
    pendingNavRef.current = null;
  };

  if (isLoading) {
    return (
      <div className="min-h-[70vh] flex flex-col justify-center items-center py-20 text-sumi-muted">
        <div className="animate-spin rounded-full h-9 w-9 border-2 border-line-strong border-t-ai"></div>
        <p className="mt-4 text-sm font-medium">Đang tải thông tin chi tiết kịch bản...</p>
      </div>
    );
  }

  return (
    <div ref={editorContainerRef} className="max-w-[1230px] mx-auto pb-20 text-sumi font-sans space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-sumi-muted font-medium mb-1">
            <span>Quản lý Nội dung</span>
            <span>/</span>
            <button
              type="button"
              onClick={handleOpenCancelConfirmation}
              className="hover:text-ai transition cursor-pointer"
            >
              Kịch bản Hội thoại
            </button>
            <span>/</span>
            <span className="text-sumi font-semibold">
              {isEditMode ? `Chỉnh sửa #${scenarioId}` : 'Thêm mới'}
            </span>
          </div>
          <h1 className="text-[26px] leading-[34px] font-bold text-sumi m-0">
            {isEditMode ? `Chỉnh sửa Kịch bản #${scenarioId}` : 'Thêm Kịch bản Đàm thoại Mới'}
          </h1>
          <p className="text-sm text-sumi-muted mt-1 m-0">
            Thiết lập thông tin chung, cấu hình trình độ JLPT, nhiệm vụ và kho kiến thức cho phiên hội thoại AI.
          </p>
        </div>

        <div className="shrink-0">
          <Button variant="secondary" icon="arrow_back" onClick={handleOpenCancelConfirmation}>
            Quay lại danh sách
          </Button>
        </div>
      </div>

      {error && (
        <div
          ref={errorBannerRef}
          className={`bg-danger-soft border border-danger/30 text-danger px-4 py-3 rounded-2xl text-xs sm:text-sm flex items-center gap-2.5 shadow-xs transition-opacity duration-500 ease-in-out ${
            isErrorFadingOut ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <Icon name="error" size={18} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmitForm} className="space-y-6">
        {/* Card 1: Thông tin cơ bản */}
        <section className="bg-paper-50 rounded-2xl border border-line p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-line">
            <h2 className="text-sm sm:text-base font-bold text-sumi flex items-center gap-2">
              <span>📋</span> Thông tin tổng quan kịch bản
            </h2>
            <span className="text-xs text-sumi-faint">Các trường có dấu (*) là bắt buộc</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-sumi mb-1.5">Mã kịch bản (ScenarioCode)</label>
              <div className="relative">
                <input
                  type="text"
                  disabled
                  value={currentScenarioCode}
                  className="w-full px-3.5 py-2.5 bg-paper-100 border border-line rounded-xl text-xs sm:text-sm font-mono font-bold text-ai cursor-not-allowed select-none"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-sumi-muted bg-paper-50 px-2 py-0.5 rounded-md border border-line font-mono shadow-2xs">
                  #{currentScenarioId}
                </span>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-sumi mb-1.5">
                Tiêu đề kịch bản <span className="text-danger">*</span>
              </label>
              <input
                type="text"
                required
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="Nhập tiêu đề kịch bản giao tiếp..."
                className="w-full px-3.5 py-2.5 bg-paper-100 border border-line rounded-xl text-xs sm:text-sm font-semibold text-sumi focus:bg-paper-50 focus:ring-2 focus:ring-ai outline-none transition"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-sumi mb-1.5">
              Mô tả chi tiết kịch bản <span className="text-danger">*</span>
            </label>
            <textarea
              required
              rows={3}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Mô tả bối cảnh tình huống hội thoại..."
              className="w-full px-3.5 py-2.5 bg-paper-100 border border-line rounded-xl text-xs sm:text-sm focus:bg-paper-50 focus:ring-2 focus:ring-ai outline-none transition"
            />
          </div>

          {/* Hình ảnh kịch bản (Thumbnail - Không bắt buộc) */}
          <div className="pt-3 border-t border-line space-y-2">
            <label className="block text-xs font-bold text-sumi">
              Hình ảnh kịch bản (Thumbnail)
              <span className="text-sumi-faint font-normal ml-1.5">(Không bắt buộc)</span>
            </label>

            {/* Layout: Cột trái (3/4) chứa 2 khung bằng nhau, Cột phải (1/4) là khung ảnh như cũ được đẩy lên ngang hàng */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-start">
              {/* Cột 1 (sm:col-span-3): 2 khung bằng nhau (Khung Option & Khung Input) */}
              <div className="sm:col-span-3 space-y-2.5">
                {/* Khung 1: Option chọn ảnh */}
                <div className="flex flex-wrap items-center gap-4 sm:gap-6 p-2.5 bg-paper-100 rounded-xl border border-line text-xs">
                  <label className="flex items-center gap-2 cursor-pointer font-medium text-sumi hover:text-sumi select-none">
                    <input
                      type="radio"
                      name="imageSourceMode"
                      value="local"
                      checked={imageSourceMode === 'local'}
                      onChange={() => setImageSourceMode('local')}
                      className="text-ai focus:ring-ai h-3.5 w-3.5"
                    />
                    <span>📁 Tải từ thiết bị (Cloudinary)</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer font-medium text-sumi hover:text-sumi select-none">
                    <input
                      type="radio"
                      name="imageSourceMode"
                      value="url"
                      checked={imageSourceMode === 'url'}
                      onChange={() => setImageSourceMode('url')}
                      className="text-ai focus:ring-ai h-3.5 w-3.5"
                    />
                    <span>🔗 Điền link ảnh (URL)</span>
                  </label>
                </div>

                {/* Khung 2: Nhập liệu tương ứng (Cùng chiều rộng với Khung 1) */}
                {imageSourceMode === 'local' && (
                  <div className="space-y-1.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleLocalImageChange}
                      className="block w-full text-xs text-sumi-muted file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-ai-soft file:text-ai hover:file:bg-ai/20 file:cursor-pointer cursor-pointer border border-line rounded-xl p-1.5 bg-paper-100"
                    />
                    <p className="text-[11px] text-sumi-faint">
                      Hỗ trợ tải lên ảnh PNG, JPG, JPEG, WebP, GIF tối đa 5MB. Ảnh được lưu trên <strong className="text-sumi-muted">Cloudinary</strong> (folder <code className="text-sumi-muted font-mono bg-paper-100 px-1 py-0.5 rounded">scenarios/</code>) và lưu đường dẫn (URL) vào cột <code className="text-sumi-muted font-mono bg-paper-100 px-1 py-0.5 rounded">Scenarios.Thumbnail</code> trong DB.
                    </p>
                    {formData.thumbnail && (
                      <div className="p-2.5 rounded-xl bg-ai-soft border border-ai/30 space-y-1.5 mt-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-ai">
                            <span>☁️</span>
                            {formData.thumbnail.includes('res.cloudinary.com')
                              ? 'Đã tải lên Cloudinary • Đường dẫn lưu vào DB (Scenarios.Thumbnail):'
                              : 'Đường dẫn ảnh hiện tại (lưu vào DB):'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <a
                              href={formData.thumbnail}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2 py-0.5 rounded-md bg-paper-50 border border-ai/30 text-[10px] font-bold text-ai hover:bg-ai-soft transition"
                            >
                              Mở ảnh ↗
                            </a>
                            <button
                              type="button"
                              onClick={handleClearImage}
                              className="px-2 py-0.5 rounded-md bg-paper-50 border border-danger/30 text-[10px] font-bold text-danger hover:bg-danger-soft transition cursor-pointer"
                            >
                              ✕ Xóa
                            </button>
                          </div>
                        </div>
                        <input
                          type="text"
                          readOnly
                          value={formData.thumbnail}
                          onClick={(e) => (e.target as HTMLInputElement).select()}
                          className="w-full px-2.5 py-1.5 bg-paper-50 border border-ai/30 rounded-lg text-[11px] font-mono text-sumi outline-none"
                        />
                      </div>
                    )}
                    <p className="hidden">
                    </p>
                  </div>
                )}

                {imageSourceMode === 'url' && (
                  <div className="space-y-1.5">
                    <input
                      type="url"
                      value={formData.thumbnail}
                      onChange={(e) => setFormData({ ...formData, thumbnail: e.target.value })}
                      placeholder="https://example.com/hinh-anh-kich-ban.jpg"
                      className="w-full px-3.5 py-2.5 bg-paper-100 border border-line rounded-xl text-xs sm:text-sm focus:bg-paper-50 focus:ring-2 focus:ring-ai outline-none transition"
                    />
                    <p className="text-[11px] text-sumi-faint">
                      Dán đường dẫn ảnh kịch bản (URL) từ internet (giống trong mục Chỉnh sửa hồ sơ).
                    </p>
                  </div>
                )}
              </div>

              {/* Cột 2 (sm:col-span-1): Khung ảnh vẫn giữ nguyên dạng ô vuông như cũ, đẩy lên ngang hàng trên cùng */}
              <div className="sm:col-span-1">
                <div className="w-full aspect-square rounded-2xl border-2 border-dashed border-line bg-paper-100 flex flex-col items-center justify-center overflow-hidden relative group shadow-2xs">
                  {isUploadingImage ? (
                    <div className="text-center p-3 text-ai animate-pulse">
                      <div className="w-8 h-8 border-3 border-ai border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                      <span className="text-xs font-semibold block">Đang tải lên Cloud...</span>
                    </div>
                  ) : formData.thumbnail ? (
                    <>
                      <img
                        src={formData.thumbnail}
                        alt="Thumbnail kịch bản"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                        <button
                          type="button"
                          onClick={handleClearImage}
                          className="px-2.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold shadow transition cursor-pointer"
                        >
                          ✕ Gỡ ảnh
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="text-center p-3 text-sumi-faint">
                      <span className="text-3xl block mb-1.5">🖼️</span>
                      <span className="text-[11px] font-medium block">Xem trước ảnh</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line">
            <div className="flex items-center gap-3">
              <button
                type="button"
                id="isActivePageToggle"
                role="switch"
                aria-checked={formData.isActive}
                onClick={() => setFormData({ ...formData, isActive: !formData.isActive })}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                  formData.isActive ? 'bg-ai' : 'bg-paper-200'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-paper-50 shadow-md ring-0 transition duration-200 ease-in-out ${
                    formData.isActive ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
              <label
                htmlFor="isActivePageToggle"
                className="text-xs sm:text-sm font-bold text-sumi cursor-pointer select-none"
              >
                Kích hoạt kịch bản ngay (Hiển thị cho học viên luyện tập)
              </label>
            </div>
            <span
              className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                formData.isActive
                  ? 'bg-success-soft text-success border-success/30'
                  : 'bg-paper-200 text-sumi-muted border-line'
              }`}
            >
              {formData.isActive ? 'Đang hiển thị' : 'Đang ẩn'}
            </span>
          </div>
        </section>

        {/* Card 2: Cấu hình trình độ JLPT */}
        <section className="bg-paper-50 rounded-2xl border border-line p-5 sm:p-6 shadow-xs space-y-5">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-line">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-sumi flex items-center gap-2">
                  <span>🎯</span> Cấu hình trình độ JLPT (N3 / N4 / N5)
                </h2>
                <p className="text-xs text-sumi-muted mt-0.5">
                  Chọn các trình độ muốn hỗ trợ (1, 2 hoặc cả 3 cấp độ). Mỗi cấp độ sẽ có vai AI, nhiệm vụ và nội dung học riêng biệt.
                </p>
              </div>

              {/* Level Selector Buttons (N5 / N4 / N3) chuẩn Hình 2 */}
              <div className="flex items-center gap-2">
                {(['N5', 'N4', 'N3'] as const).map((lvl) => {
                  const isEnabled = formData.levels[lvl].enabled;
                  const isCurrentTab = activeLevelTab === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setActiveLevelTab(lvl)}
                      className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all duration-150 cursor-pointer select-none ${
                        isEnabled
                          ? 'bg-ai text-white shadow-xs'
                          : 'bg-paper-100 hover:bg-paper-200 text-sumi-muted'
                      } ${
                        isCurrentTab
                          ? isEnabled
                            ? 'ring-2 ring-ai ring-offset-2 scale-[1.02]'
                            : 'ring-2 ring-line-strong ring-offset-2 scale-[1.02]'
                          : 'opacity-90 hover:opacity-100'
                      }`}
                    >
                      {lvl}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Active Level Form */}
          {(() => {
            const lvl = activeLevelTab;
            const lvlData = formData.levels[lvl];

            return (
              <div
                key={lvl}
                className="rounded-2xl border border-line bg-paper-100/60 p-4 sm:p-5 shadow-2xs space-y-5"
              >
                {/* Level Header Bar with On/Off Switch and AI Generator */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-line">
                  <div className="flex flex-wrap items-center gap-3">
                    {/* On / Off Switch */}
                    <div className="flex items-center gap-3 bg-paper-50 px-3.5 py-2 rounded-xl border border-line shadow-2xs">
                      <span className="text-xs font-bold text-sumi">Trạng thái trình độ JLPT {lvl}:</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={lvlData.enabled}
                        onClick={() => handleToggleLevel(lvl)}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                          lvlData.enabled ? 'bg-ai' : 'bg-paper-200'
                        }`}
                        title={lvlData.enabled ? 'Nhấn để tắt trình độ này' : 'Nhấn để bật trình độ này'}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-paper-50 shadow-md ring-0 transition duration-200 ease-in-out ${
                            lvlData.enabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                          lvlData.enabled
                            ? 'bg-success-soft text-success border border-success/30'
                            : 'bg-paper-100 text-sumi-muted border border-line'
                        }`}
                      >
                        {lvlData.enabled ? 'BẬT' : 'TẮT'}
                      </span>
                    </div>

                    <div className="text-xs text-sumi-muted font-medium hidden md:flex items-center gap-2">
                      <span>•</span>
                      <span>{lvlData.missions.length} nhiệm vụ</span>
                      <span>•</span>
                      <span>{lvlData.targetVocabularies.length} từ vựng</span>
                      <span>•</span>
                      <span>{lvlData.targetGrammars.length} ngữ pháp</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleGenerateAiContent(lvl)}
                      disabled={lvlData.isAiGenerating}
                      className="px-3.5 py-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-2xs disabled:opacity-50 cursor-pointer"
                    >
                      {lvlData.isAiGenerating ? (
                        <>
                          <span className="inline-block w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                          <span>Đang sinh...</span>
                        </>
                      ) : (
                        <>
                          <span>✨</span>
                          <span>AI Gợi ý nội dung ({lvl})</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {!lvlData.enabled && (
                  <div className="p-3 bg-warning-soft border border-warning/30 rounded-xl text-xs text-warning flex items-center gap-2">
                    <span className="text-base">ℹ️</span>
                    <span>
                      Trình độ <strong>JLPT {lvl}</strong> hiện đang <strong>TẮT</strong> (học viên sẽ không thấy trình độ này khi luyện tập). Bạn có thể cấu hình trước nội dung bên dưới và gạt nút <strong>BẬT</strong> ở trên khi muốn phát hành.
                    </span>
                  </div>
                )}

                {/* Level Details Form */}
                <div className="space-y-5">
                  {/* Vai AI (miễn phí vào phiên thoại) */}
                  <div className="bg-paper-50 p-4 rounded-xl border border-line">
                    <div>
                      <label className="flex items-center justify-between text-xs font-bold text-sumi mb-1">
                        <span>Vai nhân vật AI (AiPersona) cho cấp {lvl}</span>
                        <span
                          className={`font-medium ${
                            lvlData.aiPersona.length >= AI_PERSONA_MAX_LENGTH ? 'text-danger' : 'text-sumi-faint'
                          }`}
                        >
                          {lvlData.aiPersona.length}/{AI_PERSONA_MAX_LENGTH}
                        </span>
                      </label>
                      <input
                        type="text"
                        value={lvlData.aiPersona}
                        maxLength={AI_PERSONA_MAX_LENGTH}
                        onChange={(e) =>
                          setFormData((prev) => ({
                            ...prev,
                            levels: {
                              ...prev.levels,
                              [lvl]: {
                                ...prev.levels[lvl],
                                aiPersona: e.target.value.slice(0, AI_PERSONA_MAX_LENGTH),
                              },
                            },
                          }))
                        }
                        placeholder="Ví dụ: Quản lý cửa hàng - 店長 (nói chậm)"
                        className="w-full px-3 py-2 border border-line rounded-lg text-xs outline-none focus:ring-1 focus:ring-ai"
                      />
                      {lvlData.aiPersona && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-sumi-muted">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-ai-soft text-ai font-bold border border-ai/30">
                            <span>🎙️ Giọng gán:</span>
                            <span>
                              {(() => {
                                const text = `${lvlData.aiPersona} ${formData.title} ${lvlData.description}`.toLowerCase();
                                if (/cụ|ông lão|bà lão|người già|cao tuổi/.test(text)) {
                                  return /bà|nữ|lady/.test(text) ? 'Sayo (Bà lão)' : 'Chibi Shiki-jii (Cụ già)';
                                }
                                if (/bác sĩ|bệnh viện|phòng khám/.test(text)) {
                                  return /y tá|nữ/.test(text) ? 'Amehare Hau (Y tá)' : 'Kenzaki Mesuo (Bác sĩ)';
                                }
                                if (/phỏng vấn|giám đốc|trưởng phòng|công ty|tuyển dụng/.test(text)) {
                                  return 'Aoyama Ryusei (Trưởng phòng/Phỏng vấn)';
                                }
                                if (/bạn bè|đồng nghiệp|trẻ|quán cafe/.test(text)) {
                                  return 'Kasukabe Tsumugi (Bạn bè trẻ)';
                                }
                                return 'Shikoku Metan (Lịch sự chuẩn)';
                              })()}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-warning-soft text-warning font-bold border border-warning/30">
                            <span>🎭 Sân khấu:</span>
                            <span>
                              {(() => {
                                const text = `${lvlData.aiPersona} ${formData.title} ${formData.scenarioCode}`.toLowerCase();
                                if (/transit|ga|tàu|station/.test(text)) return 'Nhà ga JR 🚄';
                                if (/konbini|tiện lợi|siêu thị/.test(text)) return 'Cửa hàng tiện lợi 🏪';
                                if (/office|phỏng vấn|văn phòng/.test(text)) return 'Phòng họp công sở 💼';
                                if (/cafe|cà phê/.test(text)) return 'Tiệm Cafe Harajuku ☕';
                                if (/chùa|đền|zen|ryokan/.test(text)) return 'Trà đạo Zen 🍵';
                                return 'Quán Ramen / Tiệm ăn 🍜';
                              })()}
                            </span>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Nhiệm vụ (Missions) - Hỗ trợ kéo thả & đổi thứ tự */}
                  <div className="bg-paper-50 p-4 rounded-xl border border-line space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b border-line">
                      <div className="flex items-center gap-2">
                        <h3 className="text-xs font-bold text-sumi flex items-center gap-1.5">
                          <span>🎯</span> Nhiệm vụ cần hoàn thành ({lvlData.missions.length})
                        </h3>
                        <span className="text-[11px] text-sumi-faint hidden sm:inline">
                          (Kéo biểu tượng ⋮⋮ ở đầu hàng để đổi thứ tự)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddMission(lvl)}
                        className="text-xs font-bold text-ai hover:underline"
                      >
                        + Thêm nhiệm vụ
                      </button>
                    </div>
                    <div className="space-y-2 max-h-72 overflow-y-auto overflow-x-hidden pr-1.5">
                      {lvlData.missions.map((m, mIdx) => (
                        <div
                          key={mIdx}
                          draggable={activeDragId === `mission-${lvl}-${mIdx}`}
                          onDragStart={() => handleMissionDragStart(lvl, mIdx)}
                          onDragEnd={() => {
                            setDraggedMissionIndex(null);
                            setActiveDragId(null);
                          }}
                          onDragOver={handleMissionDragOver}
                          onDrop={() => {
                            handleMissionDrop(lvl, mIdx);
                            setActiveDragId(null);
                          }}
                          className={`flex items-center gap-2 bg-paper-100 p-2.5 rounded-xl border transition-all ${
                            draggedMissionIndex?.lvl === lvl && draggedMissionIndex?.index === mIdx
                              ? 'opacity-40 border-dashed border-ai bg-ai-soft'
                              : 'border-line hover:border-line-strong'
                          }`}
                        >
                          {/* Drag Handle Icon - chỉ kích hoạt kéo khi nhấn chuột tại đây */}
                          <div
                            onMouseDown={() => setActiveDragId(`mission-${lvl}-${mIdx}`)}
                            onMouseUp={() => setActiveDragId(null)}
                            className="flex items-center justify-center text-sumi-faint hover:text-sumi cursor-grab active:cursor-grabbing px-1 select-none flex-shrink-0"
                            title="Kéo để sắp xếp lại"
                          >
                            <span className="text-sm font-mono tracking-tighter leading-none select-none">⋮⋮</span>
                          </div>

                          <span className="text-xs font-bold text-sumi-faint w-5 text-center flex-shrink-0">#{mIdx + 1}</span>

                          <input
                            type="text"
                            value={m.content}
                            onChange={(e) => handleMissionChange(lvl, mIdx, 'content', e.target.value)}
                            onDragStart={(e) => e.stopPropagation()}
                            placeholder="Nội dung nhiệm vụ"
                            className="flex-1 min-w-0 px-3 py-1.5 bg-paper-50 border border-line rounded-lg text-xs outline-none focus:ring-1 focus:ring-ai"
                          />

                          <input
                            type="text"
                            value={m.target || ''}
                            onChange={(e) => handleMissionChange(lvl, mIdx, 'target', e.target.value)}
                            onDragStart={(e) => e.stopPropagation()}
                            placeholder="Mục tiêu cốt lõi"
                            className="w-32 sm:w-44 min-w-0 px-3 py-1.5 bg-paper-50 border border-line rounded-lg text-xs outline-none focus:ring-1 focus:ring-ai hidden md:block"
                          />

                          <button
                            type="button"
                            onClick={() => handleRemoveMission(lvl, mIdx)}
                            className="w-6 h-6 flex items-center justify-center text-sumi-faint hover:text-danger text-xs rounded hover:bg-danger-soft transition cursor-pointer flex-shrink-0"
                            title="Xóa nhiệm vụ"
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Từ vựng & Ngữ pháp 2 cột (Ưu tiên Kho học liệu + AI tự bổ sung) */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <ScenarioKnowledgePicker
                      type="vocab"
                      jlptLevel={lvl}
                      scenarioTitle={formData.title}
                      scenarioDescription={formData.description}
                      aiPersona={lvlData.aiPersona}
                      missions={lvlData.missions.map((m) => m.content.trim()).filter(Boolean)}
                      items={lvlData.targetVocabularies.map((v) => ({
                        id: v.id,
                        repoId: v.vocabularyId,
                        primaryText: v.word,
                        reading: v.reading,
                        meaning: v.meaning,
                      }))}
                      onAddItems={(picked) => handlePickKnowledgeItems(lvl, 'vocab', picked)}
                      onRemoveItem={(idx) => handleRemoveVocab(lvl, idx)}
                      onReorderItem={(fromIdx, toIdx) => handleReorderKnowledge(lvl, 'vocab', fromIdx, toIdx)}
                    />

                    <ScenarioKnowledgePicker
                      type="grammar"
                      jlptLevel={lvl}
                      scenarioTitle={formData.title}
                      scenarioDescription={formData.description}
                      aiPersona={lvlData.aiPersona}
                      missions={lvlData.missions.map((m) => m.content.trim()).filter(Boolean)}
                      items={lvlData.targetGrammars.map((g) => ({
                        id: g.id,
                        repoId: g.grammarId,
                        primaryText: g.pattern,
                        meaning: g.meaning,
                        exampleSentence: g.exampleSentence,
                      }))}
                      onAddItems={(picked) => handlePickKnowledgeItems(lvl, 'grammar', picked)}
                      onRemoveItem={(idx) => handleRemoveGrammar(lvl, idx)}
                      onReorderItem={(fromIdx, toIdx) => handleReorderKnowledge(lvl, 'grammar', fromIdx, toIdx)}
                    />
                  </div>
                </div>
              </div>
            );
          })()}
        </section>

        {/* Footer Actions Sticky Bar */}
        <div className="sticky bottom-4 z-20 bg-paper-50/95 backdrop-blur-md rounded-2xl border border-line p-4 shadow-lg flex items-center justify-between gap-4">
          <Button variant="secondary" onClick={handleOpenCancelConfirmation}>
            Hủy bỏ
          </Button>

          <Button
            type="submit"
            variant="primary"
            icon={isEditMode ? 'save' : 'add_circle'}
            loading={isSubmitting}
          >
            {isSubmitting
              ? 'Đang lưu kịch bản...'
              : isEditMode
              ? 'Cập nhật Kịch bản'
              : 'Tạo Kịch bản Mới'}
          </Button>
        </div>
      </form>

      {/* Confirmation Modal for Hủy bỏ */}
      {isCancelModalOpen && (
        <div className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-xs flex justify-center items-center p-4">
          <div className="bg-paper-50 text-sumi rounded-3xl max-w-md w-full p-6 shadow-2xl border border-line">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-warning-soft text-warning border border-warning/30 flex items-center justify-center flex-shrink-0">
                <Icon name="warning" size={20} />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-sumi">
                  Xác nhận rời khỏi trang {isEditMode ? 'chỉnh sửa' : 'tạo mới'} kịch bản?
                </h3>
                <p className="text-xs text-sumi-muted mt-0.5">
                  Thao tác này sẽ thoát khỏi trang soạn thảo kịch bản.
                </p>
              </div>
            </div>

            <div className="bg-warning-soft border border-warning/30 rounded-2xl p-3.5 mb-5 text-xs text-sumi leading-relaxed">
              <p className="font-bold mb-1">Lưu ý quan trọng:</p>
              <p className="text-sumi-muted">
                Nếu bạn rời khỏi trang bây giờ, toàn bộ các thay đổi và nội dung vừa nhập hiện tại sẽ bị hủy bỏ và không được lưu lại.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <Button variant="secondary" size="sm" onClick={handleDismissCancel}>
                Tiếp tục chỉnh sửa
              </Button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-danger hover:bg-red-700 text-white font-bold text-xs shadow-xs transition active:scale-95 cursor-pointer"
              >
                <Icon name="logout" size={14} />
                <span>Đồng ý rời khỏi</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
