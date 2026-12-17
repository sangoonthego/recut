import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { demoNuviaProductAnalysis } from '@/data/demoGeneration';
import { useReCutStore } from '@/store/useReCutStore';
import { useConfirmProductProfile, useProductProfileState, useRegenerateProductProfile, useRetryProductProfile, useUpdateProduct } from './product-profile-hooks';
import { useProductCommercial, useUpdateProductCommercial } from './product-commercial-hooks';
import { productProfileWorkspaceView, persistedForm } from '../api/product-profile';
import { supportReference, toUserFacingError } from '@/api/errors';
import { PublicApiError } from '@/api/client';
import { validateProductDraft } from '../model/product-draft';
import { formatVndAmount, parseVndAmount } from '../model/vnd-price';
import { sameApprovedProfile, profileStateIsCurrent } from '../api/profile-readiness';
import { blankReview, reviewForm, type ProductReviewView } from '../model/product-review';

/** Owns review drafts, revalidation and commands; Query owns the persisted snapshot. */
export function useProductReview() {
  const navigate = useNavigate();
  const { projectId = 'demo' } = useParams();
  const [search, setSearch] = useSearchParams();
  const isServerProfile = projectId !== 'demo';
  const lifetime = useRef(0);
  const currentProject = useRef(projectId); currentProject.current = projectId;
  const continuing = useRef(false);
  const saving = useRef(false);
  const dirty = useRef(false);
  const revision = useRef(0);
  const boundSource = useRef('');
  const [saveError, setSaveError] = useState('');
  const acceptedJob = search.get('profileJob');
  useEffect(() => () => { lifetime.current++; continuing.current = false; }, [projectId]);
  const profileState = useProductProfileState(isServerProfile ? projectId : undefined, acceptedJob);
  const commercialState = useProductCommercial(isServerProfile ? projectId : undefined);
  const referenceMismatch = Boolean(acceptedJob && profileState.data?.job?.id !== acceptedJob);
  const confirmProfile = useConfirmProductProfile(projectId);
  const retryProfile = useRetryProductProfile(projectId);
  const updateProduct = useUpdateProduct(projectId);
  const updateCommercial = useUpdateProductCommercial(projectId);
  const regenerateProfile = useRegenerateProductProfile(projectId);
  const setProjectMode = useReCutStore((state) => state.setProjectMode);
  const setCurrentStep = useReCutStore((state) => state.setCurrentStep);
  const productProfile = useReCutStore((state) => state.productProfile);
  const setProductProfile = useReCutStore((state) => state.setProductProfile);
  const setDemoProductDraft = useReCutStore((state) => state.setDemoProductDraft);

  const syncDemoProfile = (next: ProductReviewView) => {
    setData(next);
    setProductProfile(next);
    setDemoProductDraft((prev) => ({
      ...prev,
      name: next.name,
      brand: next.brand,
      category: next.category,
      price: next.price,
      description: next.description,
      benefits: [...next.benefits],
      claims: [...next.claims],
      ingredients: [...next.ingredients],
    }));
  };

  // Set mode to generation & step 2
  useEffect(() => {
    if (isServerProfile) return;
    setProjectMode('Generation');
    setCurrentStep(2);
  }, [isServerProfile, setProjectMode, setCurrentStep]);

  const persistedPriceAmount = commercialState.data?.price?.amount;
  const persistedPriceDisplay = persistedPriceAmount !== undefined ? formatVndAmount(persistedPriceAmount) : '—';
  const persistedPriceInput = persistedPriceAmount !== undefined ? formatVndAmount(persistedPriceAmount) : '';

  // Main state holding extracted product analysis data
  const [demoData, setData] = useState<ProductReviewView>(() => isServerProfile ? blankReview : productProfile || demoNuviaProductAnalysis);
  const data = isServerProfile ? (profileState.data ? productProfileWorkspaceView(profileState.data, persistedPriceDisplay) : undefined) ?? blankReview : demoData;
  const [activeHeroAssetId, setActiveHeroAssetId] = useState<string>(data.assets[0]?.id ?? '');
  const sourceKey = `${projectId}/${profileState.data?.product.id}/${profileState.data?.profile?.id}/${profileState.data?.profile?.version}/${profileState.data?.product.updatedAt}`;
  const conflict = isServerProfile && dirty.current && boundSource.current !== sourceKey;

  // Edit Modals
  const [isEditInfoOpen, setIsEditInfoOpen] = useState(false);
  const [addChipType, setAddChipType] = useState<'benefit' | 'claim' | 'ingredient' | null>(null);
  const [newChipValue, setNewChipValue] = useState('');

  // Form states for modals
  const [editForm, setEditForm] = useState({
    name: data.name,
    brand: data.brand,
    category: data.category,
    price: isServerProfile ? persistedPriceInput : data.price,
    description: data.description,
  });

  useEffect(() => {
    if (!isServerProfile || !profileState.data || dirty.current) return;
    const restored = productProfileWorkspaceView(profileState.data, persistedPriceDisplay);
    if (!restored) return;
    boundSource.current = sourceKey;
    setEditForm(persistedForm(profileState.data.product, persistedPriceInput));
  }, [isServerProfile, profileState.data, sourceKey, persistedPriceDisplay, persistedPriceInput]);

  function changeEditForm(value: typeof editForm) {
    dirty.current = true; revision.current++; setEditForm(value); setSaveError('');
  }
  function reloadDraft() {
    dirty.current = false; revision.current++; boundSource.current = sourceKey;
    setEditForm(isServerProfile && profileState.data ? persistedForm(profileState.data.product, persistedPriceInput) : reviewForm(data)); setSaveError('');
  }
  function closeEdit(open: boolean) {
    if (!open && saving.current) return;
    if (!open) reloadDraft();
    setIsEditInfoOpen(open);
  }

  // Currently active hero asset
  const activeHeroAsset = data.assets.find((a) => a.id === activeHeroAssetId) || data.assets[0];

  // Handlers for chip removal
  const handleRemoveBenefit = (index: number) => {
    if (isServerProfile) return toast.info('Hãy cập nhật thông tin sản phẩm để tạo một phiên bản hồ sơ mới.');
    const next = {
      ...demoData,
      benefits: demoData.benefits.filter((_, i) => i !== index),
      signals: { ...demoData.signals, benefits: Math.max(0, demoData.benefits.length - 1) },
    };
    syncDemoProfile(next);
    toast.success('Đã xóa lợi ích');
  };

  const handleRemoveClaim = (index: number) => {
    if (isServerProfile) return toast.info('Hãy cập nhật thông tin sản phẩm để tạo một phiên bản hồ sơ mới.');
    const next = {
      ...demoData,
      claims: demoData.claims.filter((_, i) => i !== index),
      signals: { ...demoData.signals, claims: Math.max(0, demoData.claims.length - 1) },
    };
    syncDemoProfile(next);
    toast.success('Đã xóa claim');
  };

  const handleRemoveIngredient = (index: number) => {
    if (isServerProfile) return toast.info('Hãy cập nhật thông tin sản phẩm để tạo một phiên bản hồ sơ mới.');
    const next = {
      ...demoData,
      ingredients: demoData.ingredients.filter((_, i) => i !== index),
      signals: { ...demoData.signals, ingredients: Math.max(0, demoData.ingredients.length - 1) },
    };
    syncDemoProfile(next);
    toast.success('Đã xóa thành phần');
  };

  // Handler for adding new chip
  const handleAddChip = () => {
    if (isServerProfile) return toast.info('Hãy cập nhật thông tin sản phẩm để tạo một phiên bản hồ sơ mới.');
    if (!newChipValue.trim() || !addChipType) return;
    const val = newChipValue.trim();

    if (addChipType === 'benefit') {
      syncDemoProfile({
        ...demoData,
        benefits: [...demoData.benefits, val],
        signals: { ...demoData.signals, benefits: demoData.benefits.length + 1 },
      });
    } else if (addChipType === 'claim') {
      syncDemoProfile({
        ...demoData,
        claims: [...demoData.claims, val],
        signals: { ...demoData.signals, claims: demoData.claims.length + 1 },
      });
    } else if (addChipType === 'ingredient') {
      syncDemoProfile({
        ...demoData,
        ingredients: [...demoData.ingredients, val],
        signals: { ...demoData.signals, ingredients: demoData.ingredients.length + 1 },
      });
    }

    toast.success('Đã thêm mục mới');
    setNewChipValue('');
    setAddChipType(null);
  };

  // Save Info Modal
  const handleSaveInfo = async () => {
    const updated = {
      ...data,
      name: editForm.name,
      brand: editForm.brand,
      category: editForm.category,
      price: editForm.price,
      description: editForm.description,
    };
    if (isServerProfile) {
      if (saving.current || conflict || !profileState.data || !profileStateIsCurrent(profileState.data, projectId)) return;
      const token = lifetime.current, submittedRevision = revision.current, expectedKey = sourceKey;
      const expected = profileState.data;
      const nextPriceAmount = parseVndAmount(editForm.price);
      if (editForm.price.trim() && nextPriceAmount === undefined) {
        setSaveError('Giá bán không hợp lệ (tối đa 1.000.000.000.000 vnđ).');
        return;
      }
      const priceChanged = nextPriceAmount !== persistedPriceAmount;
      const productFieldsChanged =
        editForm.name.trim() !== expected.product.name
        || editForm.brand.trim() !== expected.product.brand
        || editForm.category.trim() !== (expected.product.productType ?? '')
        || editForm.description.trim() !== expected.product.description;

      if (productFieldsChanged && expected.product.productType && !editForm.category.trim()) {
        setSaveError('API chưa hỗ trợ xóa loại sản phẩm đã lưu; hãy nhập loại hợp lệ.'); return;
      }
      const active = () => token === lifetime.current && currentProject.current === projectId;
      if (productFieldsChanged) {
        const errors = validateProductDraft({ ...editForm, targetAudience: expected.product.targetAudience ?? '',
          benefits: expected.product.benefits, ingredients: expected.product.ingredients, claims: expected.product.claims });
        if (Object.keys(errors).length) { setSaveError(Object.values(errors)[0]); return; }
      }
      if (!priceChanged && !productFieldsChanged) {
        dirty.current = false;
        setIsEditInfoOpen(false);
        return;
      }
      saving.current = true; setSaveError('');
      let productSaved = false;
      try {
        // Check the original revision before our own price write advances product.updatedAt.
        if (productFieldsChanged) {
          const before = await profileState.refetch();
          if (!active()) return;
          if (before.error) throw before.error;
          const latest = before.data;
          const latestKey = `${projectId}/${latest?.product.id}/${latest?.profile?.id}/${latest?.profile?.version}/${latest?.product.updatedAt}`;
          if (!profileStateIsCurrent(latest, projectId) || latestKey !== expectedKey) throw new PublicApiError({ code: 'PROFILE_NOT_READY' });
        }
        if (priceChanged) {
          await updateCommercial.mutateAsync({ amount: nextPriceAmount });
          if (!active()) return;
        }
        if (productFieldsChanged) {
          const product = await updateProduct.mutateAsync({ productId: expected.product.id, input: {
            name: editForm.name.trim(), brand: editForm.brand.trim(),
            ...(editForm.category.trim() ? { productType: editForm.category.trim() } : {}),
            description: editForm.description.trim(),
          } });
          if (!active()) return;
          if (product.id !== expected.product.id || product.projectId !== projectId) throw new PublicApiError({ code: 'BAD_RESPONSE' });
          productSaved = true;
          setSearch({ review: 'legacy', productChanged: product.id }, { replace: true });
          const accepted = await regenerateProfile.mutateAsync(product.id);
          if (!active()) return;
          setSearch({ review: 'legacy', profileJob: accepted.jobId }, { replace: true });
        }
        if (revision.current === submittedRevision) {
          dirty.current = false; setIsEditInfoOpen(false);
          toast.success(productFieldsChanged ? 'Đã lưu sản phẩm. Đang chờ phiên bản hồ sơ mới.' : 'Đã cập nhật giá sản phẩm.');
        } else toast.info('Đã lưu bản đã gửi; nháp mới hơn vẫn được giữ.');
      } catch (error) {
        if (!active()) return;
        const userError = toUserFacingError(error,
          productSaved ? 'regenerate-product-profile-after-save' : 'update-product');
        setSaveError(userError.message);
        toast.error(userError.title, { description: [userError.message, supportReference(userError)].filter(Boolean).join(' ') });
      } finally { if (active()) saving.current = false; }
      return;
    }
    syncDemoProfile(updated);
    setIsEditInfoOpen(false);
    toast.success('Đã cập nhật thông tin sản phẩm');
  };

  // Navigate to Step 3: Creative Settings
  const handleContinue = async () => {
    if (isServerProfile && profileState.data?.profile) {
      if (continuing.current || dirty.current || isEditInfoOpen || saving.current || search.has('productChanged')
        || acceptedJob && acceptedJob !== profileState.data.job?.id) return;
      continuing.current = true;
      const token = lifetime.current;
      const expected = profileState.data.profile;
      const active = () => token === lifetime.current && currentProject.current === projectId;
      try {
        const before = await profileState.refetch();
        if (!active()) return;
        if (before.error) throw before.error;
        if (!profileStateIsCurrent(before.data, projectId) || before.data?.profile?.id !== expected.id
          || before.data.profile.version !== expected.version) throw new PublicApiError({ code: 'PROFILE_NOT_READY' });
        if (expected.projectId !== projectId || profileState.data.product.projectId !== projectId
          || expected.productId !== profileState.data.product.id || expected.status === 'superseded') {
          throw new PublicApiError({ code: 'PROFILE_NOT_READY' });
        }
        const confirmed = expected.status === 'approved' ? expected : await confirmProfile.mutateAsync(expected.id);
        if (!active()) return;
        if (!sameApprovedProfile(confirmed, expected)) throw new PublicApiError({ code: 'PROFILE_NOT_READY' });
        const latest = await profileState.refetch();
        if (!active()) return;
        if (latest.error) throw latest.error;
        if (!profileStateIsCurrent(latest.data, projectId)
          || !sameApprovedProfile(latest.data?.profile, expected)) throw new PublicApiError({ code: 'PROFILE_NOT_READY' });
        toast.success('Đã xác nhận sản phẩm.');
        navigate(`/app/projects/${projectId}/creative-settings`);
      } catch (error) {
        if (!active()) return;
        const userError = toUserFacingError(error, 'confirm-product-profile');
        toast.error(userError.title, { description: [userError.message, supportReference(userError)].filter(Boolean).join(' ') });
      } finally { if (active()) continuing.current = false; }
      return;
    }
    if (isServerProfile) return;
    setProductProfile(data);
    toast.success('Chuyển sang thiết lập creative');
    navigate('/app/projects/demo/creative-settings');
  };

  const handleRetryProfile = async (jobId: string) => {
    if (referenceMismatch || saving.current) return;
    const token = lifetime.current;
    saving.current = true;
    try {
      const before = await profileState.refetch();
      if (token !== lifetime.current || currentProject.current !== projectId) return;
      if (before.error) throw before.error;
      if (before.data?.product.projectId !== projectId || before.data.job?.id !== jobId
        || before.data.job.state !== 'FAILED_RETRYABLE' || acceptedJob && acceptedJob !== jobId) return;
      await retryProfile.mutateAsync(jobId);
      if (token !== lifetime.current || currentProject.current !== projectId) return;
      toast.success('Đã khởi động lại quá trình phân tích.');
    } catch (error) {
      if (token !== lifetime.current || currentProject.current !== projectId) return;
      const userError = toUserFacingError(error, 'retry-product-profile');
      toast.error(userError.title, { description: [userError.message, supportReference(userError)].filter(Boolean).join(' ') });
    } finally { if (token === lifetime.current) saving.current = false; }
  };

  async function startSavedProduct() {
    if (!profileState.data || saving.current || referenceMismatch) return;
    const token = lifetime.current;
    saving.current = true;
    try {
      const before = await profileState.refetch();
      if (token !== lifetime.current || currentProject.current !== projectId) return;
      if (before.error) throw before.error;
      if (!before.data || before.data.product.projectId !== projectId) throw new PublicApiError({ code: 'BAD_RESPONSE' });
      if (acceptedJob && before.data.job?.id !== acceptedJob
        || before.data.job && ['QUEUED', 'RUNNING', 'FAILED_RETRYABLE'].includes(before.data.job.state)) return;
      const accepted = await regenerateProfile.mutateAsync(before.data.product.id);
      if (token !== lifetime.current || currentProject.current !== projectId) return;
      setSearch({ review: 'legacy', profileJob: accepted.jobId }, { replace: true }); setSaveError('');
    } catch (error) {
      if (token !== lifetime.current || currentProject.current !== projectId) return;
      toast.error(toUserFacingError(error, 'regenerate-product-profile').message);
    } finally { if (token === lifetime.current) saving.current = false; }
  }


  return { navigate, projectId, isServerProfile, search, acceptedJob, referenceMismatch, profileState, confirmProfile, retryProfile, updateProduct, updateCommercial, regenerateProfile, data, activeHeroAssetId, setActiveHeroAssetId, activeHeroAsset, isEditInfoOpen, setIsEditInfoOpen, addChipType, setAddChipType, newChipValue, setNewChipValue, editForm, changeEditForm, reloadDraft, closeEdit, conflict, saveError, dirty, saving, handleRemoveBenefit, handleRemoveClaim, handleRemoveIngredient, handleAddChip, handleSaveInfo, handleContinue, handleRetryProfile, startSavedProduct };
}
