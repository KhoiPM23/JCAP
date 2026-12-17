import React, { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ShadowingLessonPreview } from '../../components/shadowing/ShadowingLessonPreview';
import { shadowingRecommendationReturn } from '../../components/shadowing/library';
import '../../components/shadowing/shadowingLibrary.css';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { shadowingStorageService } from '../../services/shadowingStorageService';

export const LearnerShadowingDetailView: React.FC = () => {
  const { id } = useParams();
  const dialogueId = Number(id);
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const requestedReturn = search.get('return');
  const fromPlan = requestedReturn === '/learning/plan';
  const returnTo = fromPlan ? requestedReturn : shadowingRecommendationReturn(requestedReturn);
  const backLabel = fromPlan ? 'Kế hoạch học' : returnTo ? 'Đề xuất luyện tập' : 'Thư viện Shadowing';
  const { isDark } = useTheme();
  const { user } = useAuth();
  const learnerId = user?.id || user?.email || 'guest_learner';
  const [furigana, setFurigana] = useState(false);
  const [, refreshSaved] = useState(0);

  return (
    <div className="shl shl-detail" data-theme={isDark ? 'hoc-tap-dem' : 'kham-pha'}>
      <ShadowingLessonPreview
        key={dialogueId}
        item={dialogueId}
        backLabel={backLabel}
        progress={null}
        saved={shadowingStorageService.isBookmarked(learnerId, dialogueId)}
        onToggleSave={() => {
          shadowingStorageService.toggleBookmark(learnerId, dialogueId);
          refreshSaved(v => v + 1);
        }}
        furigana={furigana}
        onToggleFurigana={() => setFurigana(v => !v)}
        onBack={() => navigate(returnTo ?? '/shadowing')}
        onStart={url => navigate(returnTo ? url + '&' + new URLSearchParams({ return: returnTo }) : url)}
      />
    </div>
  );
};
