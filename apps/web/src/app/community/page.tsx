'use client';

import { TextInput, TextArea } from '@/components/ui/FormControls';
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Award,
  BookOpen,
  CheckCircle2,
  HelpCircle,
  MessageSquare,
  MessageSquarePlus,
  Search,
  Send,
  ShieldCheck,
  ThumbsUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  inputClassName,
} from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';

interface SubscriberAuthor {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  headlineAr: string | null;
  headlineEn?: string | null;
  role: string;
}

interface SubscriberAnswerItem {
  id: string;
  questionId: string;
  authorId: string;
  bodyAr: string;
  upvoteCount: number;
  createdAt: string;
  author: SubscriberAuthor;
  viewerHasUpvoted?: boolean;
}

interface SubscriberQuestionItem {
  id: string;
  authorId: string;
  topicAr: string;
  titleAr: string;
  bodyAr: string;
  courseId: string | null;
  courseTitleAr: string | null;
  courseTitleEn?: string | null;
  course?: { id: string; slug: string } | null;
  upvoteCount: number;
  answerCount: number;
  isResolved: boolean;
  acceptedAnswerId: string | null;
  createdAt: string;
  author: SubscriberAuthor;
  viewerHasUpvoted?: boolean;
  answers: SubscriberAnswerItem[];
}

const TOPIC_EN_MAP: Record<string, string> = {
  عام: 'General',
  'إدارة مزارع الدواجن': 'Poultry Farm Management',
  'التغذية وصياغة العلائق': 'Nutrition & Feed Formulation',
  'الأمان الحيوي والأمراض': 'Biosecurity & Diseases',
  'التسويق والمبيعات البيطرية': 'Veterinary Sales & Marketing',
  'إنتاج الماشية والألبان': 'Dairy & Cattle Production',
};

export default function SubscribersQuoraCommunityPage() {
  const { user, pushToast } = useAuth();
  const { isEn, pick, formatDate, formatNumber, formatApiError } = useI18n();
  const [loading, setLoading] = useState(true);
  const [canParticipate, setCanParticipate] = useState(false);
  const [accessReason, setAccessReason] = useState('');
  const [topics, setTopics] = useState<string[]>([
    'عام',
    'إدارة مزارع الدواجن',
    'التغذية وصياغة العلائق',
    'الأمان الحيوي والأمراض',
    'التسويق والمبيعات البيطرية',
    'إنتاج الماشية والألبان',
  ]);
  const [questions, setQuestions] = useState<SubscriberQuestionItem[]>([]);

  const [selectedTopic, setSelectedTopic] = useState<string>('all');
  const [filterMode, setFilterMode] = useState<'all' | 'top' | 'resolved' | 'unanswered'>('all');
  const [search, setSearch] = useState('');

  // Ask question composer
  const [askOpen, setAskOpen] = useState(false);
  const [qTopic, setQTopic] = useState('إدارة مزارع الدواجن');
  const [qTitle, setQTitle] = useState('');
  const [qBody, setQBody] = useState('');
  const [submittingQuestion, setSubmittingQuestion] = useState(false);

  // Answer drafts by questionId
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [busyAnswerId, setBusyAnswerId] = useState<string | null>(null);

  const getTopicLabel = (topicAr: string) =>
    isEn ? TOPIC_EN_MAP[topicAr] || topicAr : topicAr;

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (selectedTopic !== 'all') qs.set('topic', selectedTopic);
      if (filterMode !== 'all') qs.set('filter', filterMode);
      if (search.trim()) qs.set('search', search.trim());

      const res = await apiFetch<{
        access: { canParticipate: boolean; reasonAr: string; reasonEn?: string | null };
        topics: string[];
        items: SubscriberQuestionItem[];
      }>(`/community/subscribers/questions?${qs.toString()}`);

      setCanParticipate(Boolean(res.access?.canParticipate));
      setAccessReason(
        isEn
          ? res.access?.reasonEn ||
              (res.access?.canParticipate
                ? 'Active subscriber access verified'
                : 'Available exclusively for active plan or course subscribers')
          : res.access?.reasonAr || '',
      );
      if (res.topics?.length) setTopics(res.topics);
      setQuestions(res.items || []);
    } catch (err: any) {
      setCanParticipate(false);
      setQuestions([]);
      setAccessReason(
        err?.status === 401
          ? isEn
            ? 'Sign in with a subscriber account to participate in Q&A discussions'
            : 'سجّل الدخول بحساب مشترك للوصول إلى مجتمع الأسئلة والأجوبة'
          : formatApiError(
              err?.code,
              err?.message ||
                (isEn
                  ? 'The Q&A community is exclusive to active plan or course subscribers'
                  : 'مجتمع الأسئلة والأجوبة مخصص للمشتركين في الباقات أو الدورات المعتمدة'),
            ),
      );
      if (err?.status !== 401 && err?.status !== 403) {
        pushToast(
          formatApiError(
            err?.code,
            err?.message || (isEn ? 'Unable to load community questions' : 'تعذر تحميل أسئلة مجتمع المشتركين'),
          ),
          'error',
        );
      }
    } finally {
      setLoading(false);
    }
  }, [selectedTopic, filterMode, search, pushToast, isEn, formatApiError]);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qTitle.trim() || !qBody.trim()) return;
    setSubmittingQuestion(true);
    try {
      await apiFetch('/community/subscribers/questions', {
        method: 'POST',
        body: JSON.stringify({
          topicAr: qTopic,
          titleAr: qTitle.trim(),
          bodyAr: qBody.trim(),
        }),
      });
      pushToast(
        isEn ? 'Your question has been posted' : 'تم نشر سؤالك في مجتمع المشتركين بنجاح',
        'success',
      );
      setQTitle('');
      setQBody('');
      setAskOpen(false);
      await loadQuestions();
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Unable to post question' : 'تعذر نشر السؤال')),
        'error',
      );
    } finally {
      setSubmittingQuestion(false);
    }
  };

  const handleCreateAnswer = async (questionId: string) => {
    const bodyText = (answerDrafts[questionId] || '').trim();
    if (bodyText.length < 5) {
      pushToast(
        isEn
          ? 'Please enter a helpful answer (at least 5 characters)'
          : 'يرجى كتابة إجابة واضحة (5 أحرف على الأقل)',
        'error',
      );
      return;
    }
    setBusyAnswerId(questionId);
    try {
      await apiFetch(`/community/subscribers/questions/${questionId}/answers`, {
        method: 'POST',
        body: JSON.stringify({ bodyAr: bodyText }),
      });
      pushToast(isEn ? 'Answer posted successfully' : 'تم نشر إجابتك بنجاح', 'success');
      setAnswerDrafts((prev) => ({ ...prev, [questionId]: '' }));
      await loadQuestions();
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Failed to post answer' : 'تعذر إرسال الإجابة')),
        'error',
      );
    } finally {
      setBusyAnswerId(null);
    }
  };

  const handleToggleQuestionUpvote = async (questionId: string) => {
    try {
      await apiFetch(`/community/subscribers/questions/${questionId}/upvote`, {
        method: 'POST',
      });
      await loadQuestions();
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Active subscription required to vote' : 'يلزم اشتراك نشط للتصويت')),
        'error',
      );
    }
  };

  const handleToggleAnswerUpvote = async (answerId: string) => {
    try {
      await apiFetch(`/community/subscribers/answers/${answerId}/upvote`, {
        method: 'POST',
      });
      await loadQuestions();
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Active subscription required to vote' : 'يلزم اشتراك نشط للتصويت')),
        'error',
      );
    }
  };

  const handleAcceptAnswer = async (questionId: string, answerId: string | null) => {
    try {
      await apiFetch(`/community/subscribers/questions/${questionId}/accept-answer`, {
        method: 'POST',
        body: JSON.stringify({ answerId }),
      });
      pushToast(
        answerId
          ? isEn
            ? 'Accepted as best solution'
            : 'تم اعتماد الإجابة كأفضل حل'
          : isEn
            ? 'Best solution status removed'
            : 'تم إلغاء اعتماد الإجابة',
        'success',
      );
      await loadQuestions();
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Failed to update answer status' : 'تعذر تحديث حالة الإجابة')),
        'error',
      );
    }
  };

  const renderRoleBadge = (role: string) => {
    if (role === 'ADMIN' || role === 'SUPER_ADMIN') {
      return <Badge tone="purple">{isEn ? 'BOSLA Team' : 'إدارة بوصلة'}</Badge>;
    }
    if (role === 'INSTRUCTOR') {
      return <Badge tone="info">{isEn ? 'Certified Instructor' : 'مدرب وخبير معتمد'}</Badge>;
    }
    return <Badge tone="success">{isEn ? 'Active Subscriber' : 'مشترك نشط'}</Badge>;
  };

  return (
    <PublicPageLayout>
      {/* Hero Banner */}
      <section className="border-b border-bosla-line bg-bosla-deep py-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs sm:text-sm font-medium text-bosla-tealText flex items-center gap-2">
                <Users className="h-4 w-4 shrink-0" />
                {isEn
                  ? 'Interactive Subscribers Community — Practical Q&A'
                  : 'مجتمع المشتركين التفاعلي — أسئلة وأجوبة تطبيقية'}
              </p>
              <h1 className="text-3xl font-semibold text-bosla-ink sm:text-4xl">
                {isEn ? 'Subscribers Q&A Community' : 'مجتمع أسئلة وأجوبة المشتركين'}
              </h1>
              <p className="text-base leading-relaxed text-bosla-muted">
                {isEn
                  ? 'A dedicated space for monthly, annual, and course subscribers to ask field-level questions and exchange solutions directly with certified BOSLA instructors.'
                  : 'مساحة معرفية مخصصة لجميع المشتركين في الباقات الشهرية والسنوية أو الدورات والبرامج الفردية لطرح الأسئلة الميدانية وتبادل الخبرات مع المدربين والزملاء بأسلوب مبسط ومباشر.'}
              </p>
            </div>

            <div className="flex flex-col items-start sm:items-end gap-3">
              {canParticipate ? (
                <Button
                  id="open-ask-question-btn"
                  type="button"
                  variant="primary"
                  size="lg"
                  onClick={() => setAskOpen((v) => !v)}
                >
                  <MessageSquarePlus className="h-5 w-5" />
                  {askOpen
                    ? isEn
                      ? 'Close Question Form'
                      : 'إغلاق نموذج السؤال'
                    : isEn
                      ? 'Ask a New Question'
                      : 'اسأل سؤالاً جديداً'}
                </Button>
              ) : (
                <Link href="/pricing">
                  <Button type="button" variant="primary" size="lg">
                    <ShieldCheck className="h-5 w-5" />
                    {isEn ? 'Subscribe to Join Discussions' : 'اشترك الآن للمشاركة في المجتمع'}
                  </Button>
                </Link>
              )}
              <p className="text-xs font-semibold text-bosla-muted">{accessReason}</p>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 space-y-8">
        {/* Ask Question Form */}
        {askOpen && canParticipate && (
          <Card className="p-6 border-[#8CA2FF]">
            <h2 className="text-lg font-extrabold text-bosla-ink mb-4 flex items-center gap-2">
              <HelpCircle className="h-5 w-5 text-bosla-tealText" />
              {isEn
                ? 'Ask BOSLA Instructors & Subscribers'
                : 'اطرح سؤالك على المدربين والمشتركين'}
            </h2>
            <form onSubmit={handleCreateQuestion} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <Field
                    id="quora-title"
                    label={isEn ? 'Clear Question Title' : 'عنوان السؤال بوضوح'}
                    required
                  >
                    <TextInput
                      id="quora-title"
                      value={qTitle}
                      onChange={(e) => setQTitle(e.target.value)}
                      placeholder={
                        isEn
                          ? 'e.g. How to set minimum ventilation in week 1 to control ammonia and humidity?'
                          : 'مثال: كيف أضبط التهوية الدنيا في الأسبوع الأول لتقليل الرطوبة والأمونيا؟'
                      }
                      required
                    />
                  </Field>
                </div>
                <div>
                  <Field id="quora-topic" label={isEn ? 'Topic / Track' : 'التصنيف / المجال'}>
                    <select
                      id="quora-topic"
                      className={inputClassName}
                      value={qTopic}
                      onChange={(e) => setQTopic(e.target.value)}
                    >
                      {topics.map((t) => (
                        <option key={t} value={t}>
                          {getTopicLabel(t)}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              </div>

              <Field
                id="quora-body"
                label={isEn ? 'Question Details or Field Case' : 'تفاصيل السؤال أو الحالة الميدانية'}
                required
              >
                <TextArea
                  id="quora-body"
                  rows={4}
                  value={qBody}
                  onChange={(e) => setQBody(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Include bird age, strain, clinical signs, or measurements so instructors can provide accurate feedback...'
                      : 'اذكر العمر، السلالة، الأعراض أو الأرقام المتاحة لديك ليتمكن المدربون والزملاء من إعطائك إجابة دقيقة...'
                  }
                  required
                />
              </Field>

              <div className="flex justify-end gap-3">
                <Button type="button" variant="outline" onClick={() => setAskOpen(false)}>
                  {isEn ? 'Cancel' : 'إلغاء'}
                </Button>
                <Button type="submit" variant="primary" disabled={submittingQuestion}>
                  <Send className="h-4 w-4" />
                  {submittingQuestion
                    ? isEn
                      ? 'Posting...'
                      : 'جاري النشر...'
                    : isEn
                      ? 'Post Question'
                      : 'نشر السؤال في المجتمع'}
                </Button>
              </div>
            </form>
          </Card>
        )}

        {!canParticipate && (
          <AlertBanner
            tone="info"
            title={
              isEn
                ? 'Visitor Read-Only Mode — Posting is for Subscribers'
                : 'وضع القراءة للزوار — المشاركة للمشتركين فقط'
            }
          >
            {isEn
              ? 'You can browse approved questions and answers. To post a new question or contribute answers, subscribe to a membership plan or individual course.'
              : 'يمكنك تصفح الأسئلة والإجابات المعتمدة. لطرح سؤال جديد أو إضافة إجابة، اشترك في إحدى باقات الأكاديمية الشهرية/السنوية أو اشترك في أي كورس أو برنامج تدريبي منفرد.'}
          </AlertBanner>
        )}

        {/* Filters & Search Bar */}
        <Card className="p-4 space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-bosla-muted" />
              <input
                id="quora-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  isEn
                    ? 'Search questions and answers...'
                    : 'ابحث في أسئلة وإجابات المشتركين...'
                }
                className={`${inputClassName} ps-10`}
                aria-label={
                  isEn
                    ? 'Search subscriber questions and answers'
                    : 'ابحث في أسئلة وإجابات المشتركين'
                }
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: isEn ? 'Latest Questions' : 'أحدث الأسئلة' },
                  { id: 'top', label: isEn ? 'Top Upvoted' : 'الأكثر تأييداً' },
                  { id: 'resolved', label: isEn ? 'Answered' : 'تمت الإجابة' },
                  { id: 'unanswered', label: isEn ? 'Unanswered' : 'بانتظار الإجابة' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`min-h-[40px] rounded-xl border px-3.5 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                    filterMode === tab.id
                      ? 'border-[#C084FC]/60 bg-[#6B21A8] text-white'
                      : 'border-bosla-line bg-bosla-deep text-bosla-muted hover:text-bosla-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-bosla-line pt-3">
            <button
              type="button"
              onClick={() => setSelectedTopic('all')}
              className={`rounded-full border px-3 py-1 text-xs font-bold transition-colors cursor-pointer ${
                selectedTopic === 'all'
                  ? 'border-[#8CA2FF] bg-bosla-surfaceHover text-bosla-ink'
                  : 'border-bosla-line bg-bosla-deep text-bosla-muted hover:text-bosla-ink'
              }`}
            >
              {isEn ? 'All Topics' : 'جميع المواضيع'}
            </button>
            {topics.map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => setSelectedTopic(topic)}
                className={`rounded-full border px-3 py-1 text-xs font-bold transition-colors cursor-pointer ${
                  selectedTopic === topic
                    ? 'border-[#8CA2FF] bg-bosla-surfaceHover text-bosla-ink'
                    : 'border-bosla-line bg-bosla-deep text-bosla-muted hover:text-bosla-ink'
                }`}
              >
                {getTopicLabel(topic)}
              </button>
            ))}
          </div>
        </Card>

        {/* Questions Feed */}
        {loading ? (
          <Card className="p-10 text-center text-sm text-bosla-muted">
            {isEn ? 'Loading questions and answers...' : 'جاري تحميل الأسئلة والإجابات...'}
          </Card>
        ) : questions.length === 0 ? (
          <EmptyState
            title={isEn ? 'No matching questions found' : 'لا توجد أسئلة مطابقة حالياً'}
            description={
              isEn
                ? 'Be the first to ask a question in this topic and receive practical guidance from instructors and peers.'
                : 'كن أول من يطرح سؤالاً في هذا المجال ليشاركك المدربون والزملاء بالإجابات العملية.'
            }
          />
        ) : (
          <div className="space-y-6">
            {questions.map((q) => (
              <Card key={q.id} className="p-6 space-y-5">
                {/* Question Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="info">{getTopicLabel(q.topicAr)}</Badge>
                    {q.isResolved ? (
                      <Badge tone="success">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isEn ? 'Answered' : 'تمت الإجابة'}
                      </Badge>
                    ) : (
                      <Badge tone="warning">
                        {isEn ? 'Open for Answers' : 'مفتوح للإجابة'}
                      </Badge>
                    )}
                    {q.course && q.courseTitleAr && (
                      <Link href={`/courses/${q.course.slug}`}>
                        <Badge tone="neutral">
                          <BookOpen className="h-3 w-3" />
                          {pick(q, 'courseTitle').text || q.courseTitleAr}
                        </Badge>
                      </Link>
                    )}
                  </div>
                  <span className="text-xs tabular-nums text-bosla-muted">
                    {formatDate(q.createdAt)}
                  </span>
                </div>

                {/* Author */}
                <div className="flex items-center gap-2.5 text-xs">
                  <span className="font-extrabold text-bosla-ink">{q.author.fullName}</span>
                  {renderRoleBadge(q.author.role)}
                  {q.author.headlineAr && (
                    <span className="text-bosla-muted">
                      — {pick(q.author, 'headline').text || q.author.headlineAr}
                    </span>
                  )}
                </div>

                {/* Question Title & Body (User-Generated Content preserved as posted) */}
                <div className="space-y-2">
                  <h2 className="text-xl font-extrabold text-bosla-ink leading-snug">
                    <bdi>{q.titleAr}</bdi>
                  </h2>
                  <p className="text-sm sm:text-base leading-relaxed text-bosla-muted whitespace-pre-line">
                    <bdi>{q.bodyAr}</bdi>
                  </p>
                </div>

                {/* Question Actions */}
                <div className="flex flex-wrap items-center gap-3 border-y border-bosla-line py-3">
                  <Button
                    type="button"
                    size="sm"
                    variant={q.viewerHasUpvoted ? 'primary' : 'outline'}
                    onClick={() => void handleToggleQuestionUpvote(q.id)}
                  >
                    <ThumbsUp className="h-4 w-4" />
                    {isEn ? 'Upvote' : 'تأييد السؤال'} (
                    <span className="tabular-nums">{formatNumber(q.upvoteCount)}</span>)
                  </Button>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold tabular-nums text-bosla-muted">
                    <MessageSquare className="h-4 w-4 text-bosla-tealText" />
                    {isEn
                      ? `${formatNumber(q.answers.length)} answers`
                      : `${formatNumber(q.answers.length)} إجابة`}
                  </span>
                </div>

                {/* Answers List */}
                {q.answers.length > 0 && (
                  <div className="space-y-3">
                    {q.answers.map((ans) => {
                      const isAccepted = q.acceptedAnswerId === ans.id;
                      const canMarkBest =
                        user &&
                        (user.id === q.authorId ||
                          user.role === 'ADMIN' ||
                          user.role === 'SUPER_ADMIN' ||
                          user.role === 'INSTRUCTOR');
                      return (
                        <div
                          key={ans.id}
                          className={`rounded-xl border p-4 space-y-2.5 ${
                            isAccepted
                              ? 'border-[#77E2B5] bg-bosla-deep'
                              : 'border-bosla-line bg-bosla-deep/80'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <UserCheck className="h-4 w-4 text-bosla-tealText" />
                              <strong className="text-bosla-ink">{ans.author.fullName}</strong>
                              {renderRoleBadge(ans.author.role)}
                              {isAccepted && (
                                <Badge tone="success">
                                  <Award className="h-3.5 w-3.5" />
                                  {isEn ? 'Best Accepted Answer' : 'أفضل إجابة معتمدة'}
                                </Badge>
                              )}
                            </div>
                            <span className="text-xs tabular-nums text-bosla-muted">
                              {formatDate(ans.createdAt)}
                            </span>
                          </div>

                          <p className="text-sm sm:text-base leading-relaxed text-bosla-ink whitespace-pre-line">
                            <bdi>{ans.bodyAr}</bdi>
                          </p>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <Button
                              type="button"
                              size="sm"
                              variant={ans.viewerHasUpvoted ? 'primary' : 'outline'}
                              onClick={() => void handleToggleAnswerUpvote(ans.id)}
                            >
                              <ThumbsUp className="h-3.5 w-3.5" />
                              {isEn
                                ? `Helpful (${formatNumber(ans.upvoteCount)})`
                                : `مفيد (${formatNumber(ans.upvoteCount)})`}
                            </Button>

                            {canMarkBest && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  void handleAcceptAnswer(q.id, isAccepted ? null : ans.id)
                                }
                              >
                                <CheckCircle2 className="h-4 w-4 text-bosla-success" />
                                {isAccepted
                                  ? isEn
                                    ? 'Unmark Solution'
                                    : 'إلغاء الاعتماد'
                                  : isEn
                                    ? 'Mark as Best Answer'
                                    : 'اعتماد كأفضل إجابة'}
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Add Answer Composer */}
                {canParticipate && (
                  <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                    <input
                      id={`quora-answer-${q.id}`}
                      type="text"
                      value={answerDrafts[q.id] || ''}
                      onChange={(e) =>
                        setAnswerDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      placeholder={
                        isEn
                          ? 'Add your answer or practical experience...'
                          : 'أضف إجابتك أو خبرتك العملية على هذا السؤال...'
                      }
                      className={`${inputClassName} flex-1`}
                      aria-label={isEn ? 'Add your answer' : 'أضف إجابتك'}
                    />
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={busyAnswerId === q.id}
                      onClick={() => void handleCreateAnswer(q.id)}
                    >
                      <Send className="h-4 w-4" />
                      {busyAnswerId === q.id
                        ? isEn
                          ? 'Posting...'
                          : 'جاري النشر...'
                        : isEn
                          ? 'Post Answer'
                          : 'نشر الإجابة'}
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>
    </PublicPageLayout>
  );
}
