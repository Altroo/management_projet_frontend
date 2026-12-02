'use client';

import { listReturnUrl } from '@/utils/listReturn';
import { runWithCleanup } from '@/utils/runWithCleanup';
import { useState, type ChangeEvent, type FC, type MouseEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
	Alert,
	Box,
	Button,
	Card,
	CardContent,
	Checkbox,
	Divider,
	FormControlLabel,
	InputAdornment,
	Stack,
	Typography,
} from '@mui/material';
import {
	Add as AddIcon,
	ArrowBack as ArrowBackIcon,
	Assignment as AssignmentIcon,
	AttachMoney as AttachMoneyIcon,
	CalendarMonth as CalendarMonthIcon,
	Category as CategoryIcon,
	Edit as EditIcon,
	Notes as NotesIcon,
	Person as PersonIcon,
	Percent as PercentIcon,
	Warning as WarningIcon,
} from '@mui/icons-material';
import { useFormik } from 'formik';
import { toFormikValidationSchema } from 'zod-formik-adapter';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { fr } from 'date-fns/locale';
import { format, parseISO } from 'date-fns';
import type { SessionProps } from '@/types/_initTypes';
import type { ExpenseFormValues, ExpenseType, QuoteType, ServiceFeeType } from '@/types/projectTypes';
import type { DropDownType } from '@/types/accountTypes';
import NavigationBar from '@/components/layouts/navigationBar/navigationBar';
import { Protected } from '@/components/layouts/protected/protected';
import CustomTextInput from '@/components/formikElements/customTextInput/customTextInput';
import CustomAutoCompleteSelect from '@/components/formikElements/customAutoCompleteSelect/customAutoCompleteSelect';
import PrimaryLoadingButton from '@/components/htmlElements/buttons/primaryLoadingButton/primaryLoadingButton';
import AiAssistantControl from '@/components/shared/aiAssistantControl/aiAssistantControl';
import ApiProgress from '@/components/formikElements/apiLoading/apiProgress/apiProgress';
import EntityCrudControls from '@/components/shared/entityCrudControls/entityCrudControls';
import {
	buildAttachmentFormData,
	ExpenseAttachmentsFormSection,
	type QueuedAttachment,
} from '@/components/shared/entityAttachments/entityAttachments';
import { textInputTheme } from '@/utils/themes';
import { expenseSchema } from '@/utils/formValidationSchemas';
import { getLabelForKey, setFormikAutoErrors } from '@/utils/helpers';
import { EXPENSES_LIST } from '@/utils/routes';
import { useLanguage, useToast } from '@/utils/hooks';
import {
	useCreateExpenseCategoryMutation,
	useCreateExpenseSubCategoryMutation,
	useCreateExpenseMutation,
	useDeleteExpenseCategoryMutation,
	useDeleteExpenseSubCategoryMutation,
	useGetExpenseTaxonomyQuery,
	useGetExpenseQuery,
	useGetQuoteQuery,
	useGetQuotesQuery,
	useGetProjectsListQuery,
	useGetSuppliersQuery,
	useUpdateExpenseCategoryMutation,
	useUpdateExpenseSubCategoryMutation,
	useUploadExpenseAttachmentMutation,
	useUpdateExpenseMutation,
} from '@/store/services/project';
import { useInitAccessToken } from '@/contexts/InitContext';
import Styles from '@/styles/dashboard/dashboard.module.sass';

const inputTheme = textInputTheme();

type ExpenseFormContentProps = {
	token: string | undefined;
	id?: number;
	quote?: QuoteType;
	onSaved?: () => void;
	onCancel?: () => void;
	onSubmittingChange?: (pending: boolean) => void;
};

export const ExpenseFormContent: FC<ExpenseFormContentProps> = ({
	token,
	id,
	quote,
	onSaved,
	onCancel,
	onSubmittingChange,
}) => {
	const { t } = useLanguage();
	const { onSuccess, onError } = useToast();
	const isEditMode = id !== undefined;
	const router = useRouter();
	const params = useSearchParams();
	const initialQuoteId = quote?.id ?? Number(params.get('quote'));
	const { data: fetchedInitialQuote } = useGetQuoteQuery(
		{ id: initialQuoteId },
		{ skip: !token || isEditMode || !initialQuoteId || Boolean(quote) },
	);

	const initialQuote = quote ?? fetchedInitialQuote;
	const { data: rawData } = useGetExpenseQuery({ id: id! }, { skip: !token || !isEditMode });

	const { data: projectsData } = useGetProjectsListQuery({}, { skip: !token });
	const { data: expenseTaxonomy } = useGetExpenseTaxonomyQuery(undefined, { skip: !token });
	const { data: suppliersData } = useGetSuppliersQuery({}, { skip: !token });

	const projectItems: DropDownType[] = (() => {
		const projects = Array.isArray(projectsData)
			? projectsData
			: projectsData && 'results' in projectsData
				? projectsData.results
				: [];
		return projects.map((p) => ({ code: String(p.id), value: p.nom }));
	})();

	const categoryItems: DropDownType[] = (() => {
		return (expenseTaxonomy ?? []).map((category) => ({ code: String(category.id), value: category.name }));
	})();

	const supplierItems: DropDownType[] = (() => {
		return (suppliersData ?? []).map((supplier) => ({ code: String(supplier.id), value: supplier.nom }));
	})();

	const serviceFeeTypeItems: DropDownType[] = [
		{ code: 'percentage', value: t.expenses.serviceFeePercent },
		{ code: 'fixed', value: t.expenses.serviceFeeFixed },
	];

	const [createExpenseCategory] = useCreateExpenseCategoryMutation();
	const [updateExpenseCategory] = useUpdateExpenseCategoryMutation();
	const [deleteExpenseCategory] = useDeleteExpenseCategoryMutation();
	const [createExpenseSubCategory] = useCreateExpenseSubCategoryMutation();
	const [updateExpenseSubCategory] = useUpdateExpenseSubCategoryMutation();
	const [deleteExpenseSubCategory] = useDeleteExpenseSubCategoryMutation();
	const [createExpense, { isLoading: isCreateLoading }] = useCreateExpenseMutation();
	const [updateExpense, { isLoading: isUpdateLoading }] = useUpdateExpenseMutation();
	const [uploadExpenseAttachment] = useUploadExpenseAttachmentMutation();
	const [isPending, setIsPending] = useState(false);
	const [queuedAttachments, setQueuedAttachments] = useState<QueuedAttachment[]>([]);

	const formik = useFormik<ExpenseFormValues>({
		initialValues: {
			project: rawData?.project ?? initialQuote?.project ?? (Number(params.get('project')) || ''),
			quote: rawData?.quote ?? initialQuote?.id ?? null,
			date: rawData?.date ?? '',
			category: rawData?.category ?? initialQuote?.category ?? '',
			sous_categorie: rawData?.sous_categorie ?? initialQuote?.sous_categorie ?? '',
			element: rawData?.element ?? '',
			description: rawData?.description ?? '',
			montant: rawData?.montant ?? '',
			frais_de_service: rawData?.frais_de_service ?? false,
			frais_de_service_valeur: rawData?.frais_de_service_valeur ?? '',
			frais_de_service_type: rawData?.frais_de_service_type ?? 'fixed',
			supplier: rawData?.supplier ?? initialQuote?.supplier ?? '',
			notes: rawData?.notes ?? '',
			globalError: '',
		},
		enableReinitialize: true,
		validateOnMount: true,
		validationSchema: toFormikValidationSchema(expenseSchema),
		onSubmit: async (data, { setFieldError }) => {
			setIsPending(true);
			onSubmittingChange?.(true);
			// eslint-disable-next-line @typescript-eslint/no-unused-vars
			const { globalError, ...fields } = data;
			const payload = {
				...fields,
				frais_de_service_valeur: fields.frais_de_service ? fields.frais_de_service_valeur : null,
				frais_de_service_type: fields.frais_de_service ? fields.frais_de_service_type : 'fixed',
				supplier: fields.supplier === '' ? null : fields.supplier,
			};
			await runWithCleanup(
				async () => {
					try {
						if (isEditMode) {
							await updateExpense({ id: id!, data: payload }).unwrap();
							onSuccess(t.expenses.expenseUpdatedSuccess);
						} else {
							const createdExpense = (await createExpense({ data: payload }).unwrap()) as ExpenseType;
							if (queuedAttachments.length > 0) {
								await Promise.all(
									queuedAttachments.map((attachment) =>
										uploadExpenseAttachment({
											id: createdExpense.id,
											data: buildAttachmentFormData(attachment),
										}).unwrap(),
									),
								);
								setQueuedAttachments([]);
							}
							onSuccess(t.expenses.expenseAddedSuccess);
						}
						if (onSaved) onSaved();
						else router.push(listReturnUrl(EXPENSES_LIST));
					} catch (e) {
						setFormikAutoErrors({ e, setFieldError });
						onError(isEditMode ? t.expenses.expenseUpdateError : t.expenses.expenseAddError);
					}
				},
				() => {
					setIsPending(false);
					onSubmittingChange?.(false);
				},
			);
		},
	});

	const { data: quotes = [], error: quotesError } = useGetQuotesQuery(
		{ project: Number(formik.values.project), status: 'validated' },
		{ skip: !token || !formik.values.project },
	);
	const quoteItems = quotes.map((quote) => ({
		code: String(quote.id),
		value: `${quote.number} — ${quote.supplier_name} — ${Number(quote.amount_ttc).toLocaleString('fr-MA')} MAD`,
	}));
	const selectedQuote = quotes.find((quote) => quote.id === formik.values.quote);
	const selectedProject = projectItems.find((p) => p.code === String(formik.values.project)) ?? null;
	const selectedCategory = categoryItems.find((c) => c.code === String(formik.values.category)) ?? null;
	const selectedSupplier = supplierItems.find((s) => s.code === String(formik.values.supplier)) ?? null;

	const subCategoryItems: DropDownType[] = (() => {
		const activeCategory = (expenseTaxonomy ?? []).find((category) => category.id === Number(formik.values.category));
		return (activeCategory?.subcategories ?? []).map((subCategory) => ({
			code: String(subCategory.id),
			value: subCategory.name,
		}));
	})();

	const selectedSubCategory = subCategoryItems.find((sc) => sc.code === String(formik.values.sous_categorie)) ?? null;
	const selectedServiceFeeType =
		serviceFeeTypeItems.find((item) => item.code === formik.values.frais_de_service_type) ?? serviceFeeTypeItems[1];

	const validationEntries = Object.entries(formik.errors).filter(([k]) => k !== 'globalError') as [string, string][];
	const hasValidationErrors = validationEntries.length > 0;
	const showValidationAlert = hasValidationErrors && formik.submitCount > 0;

	const isLoading = isCreateLoading || isUpdateLoading || isPending;

	return (
		<LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={fr}>
			<Stack spacing={3} sx={{ p: { xs: 2, md: 3 } }}>
				{!onCancel && (
					<Stack
						direction="row"
						sx={{
							justifyContent: 'space-between',
						}}
					>
						<Button
							variant="outlined"
							startIcon={<ArrowBackIcon />}
							onClick={() => router.push(listReturnUrl(EXPENSES_LIST))}
							sx={{ whiteSpace: 'nowrap' }}
						>
							{t.expenses.expensesList}
						</Button>
					</Stack>
				)}

				{showValidationAlert && (
					<Alert severity="error" icon={<WarningIcon />}>
						<Typography
							variant="subtitle2"
							sx={{
								fontWeight: 600,
							}}
						>
							{t.common.validationErrorsDetected}
						</Typography>
						<ul style={{ margin: '8px 0', paddingLeft: '20px' }}>
							{validationEntries.map(([key, err]) => (
								<li key={key}>
									<Typography variant="body2">
										<strong>{getLabelForKey(t.rawData.fieldLabels.expense, key)}</strong> : {err}
									</Typography>
								</li>
							))}
						</ul>
					</Alert>
				)}

				{isLoading && <ApiProgress backdropColor="#FFFFFF" circularColor="#0D070B" />}

				<form onSubmit={formik.handleSubmit}>
					<Stack spacing={3}>
						{/* Main Info */}
						<Card elevation={2} sx={{ borderRadius: 2 }}>
							<CardContent sx={{ p: 3 }}>
								<Stack
									direction="row"
									spacing={2}
									sx={{
										alignItems: 'center',
										mb: 2,
									}}
								>
									<AttachMoneyIcon color="primary" />
									<Typography
										variant="h6"
										sx={{
											fontWeight: 700,
										}}
									>
										{t.expenses.expenseDetails}
									</Typography>
								</Stack>
								<Divider sx={{ mb: 3 }} />
								<Stack spacing={2.5}>
									<CustomAutoCompleteSelect
										id="project"
										disabled={Boolean(quote)}
										size="small"
										noOptionsText={t.projects.noProjectFound}
										label={`${t.common.project} *`}
										items={projectItems}
										theme={inputTheme}
										value={selectedProject}
										fullWidth
										onChange={(_, newVal) => {
											void formik.setFieldValue('quote', null);
											void formik.setFieldValue('project', newVal ? Number(newVal.code) : '');
										}}
										onBlur={formik.handleBlur('project')}
										error={formik.submitCount > 0 && Boolean(formik.errors.project)}
										helperText={formik.submitCount > 0 ? ((formik.errors.project as string) ?? '') : ''}
										startIcon={<AssignmentIcon fontSize="small" />}
									/>
									{quotesError && <Alert severity="error">{t.quotes.loadError}</Alert>}
									<CustomAutoCompleteSelect
										id="quote"
										disabled={Boolean(quote)}
										size="small"
										noOptionsText={t.common.noOptions}
										label={t.quotes.quoteLink}
										items={quoteItems}
										theme={inputTheme}
										value={quoteItems.find((item) => item.code === String(formik.values.quote)) ?? null}
										fullWidth
										onChange={(_, item) => {
											const quote = quotes.find((row) => String(row.id) === item?.code);
											void formik.setValues({
												...formik.values,
												quote: quote?.id ?? null,
												...(quote
													? {
															supplier: quote.supplier,
															category: quote.category ?? '',
															sous_categorie: quote.sous_categorie ?? '',
														}
													: {}),
											});
										}}
										error={formik.submitCount > 0 && Boolean(formik.errors.quote)}
										helperText={formik.errors.quote || t.quotes.linkHelp}
									/>
									{selectedQuote &&
										Number(selectedQuote.spent) -
											(rawData?.quote === selectedQuote.id ? Number(rawData.montant) : 0) +
											Number(formik.values.montant.replace(',', '.')) >
											Number(selectedQuote.amount_ttc) && <Alert severity="warning">{t.quotes.overrun}</Alert>}
									<CustomTextInput
										theme={inputTheme}
										id="description"
										type="text"
										size="small"
										label={`${t.common.description} *`}
										value={formik.values.description}
										onChange={formik.handleChange('description')}
										onBlur={formik.handleBlur('description')}
										error={formik.submitCount > 0 && Boolean(formik.errors.description)}
										helperText={formik.submitCount > 0 ? (formik.errors.description ?? '') : ''}
										fullWidth
										startIcon={<NotesIcon fontSize="small" />}
									/>
									<AiAssistantControl
										value={formik.values.description}
										onApply={(value) => void formik.setFieldValue('description', value)}
										context="expense"
									/>
									<Stack direction="row" spacing={2}>
										<CustomTextInput
											theme={inputTheme}
											id="montant"
											type="text"
											size="small"
											label={`${t.common.amount} (MAD) *`}
											value={formik.values.montant}
											onChange={(e: ChangeEvent<HTMLInputElement>) => {
												if (/^(0|[1-9]\d*)?([.,]\d*)?$/.test(e.target.value))
													void formik.setFieldValue('montant', e.target.value);
											}}
											onBlur={formik.handleBlur('montant')}
											error={formik.submitCount > 0 && Boolean(formik.errors.montant)}
											helperText={formik.submitCount > 0 ? (formik.errors.montant ?? '') : ''}
											fullWidth
											startIcon={<AttachMoneyIcon fontSize="small" />}
											slotProps={{ input: { inputProps: { inputMode: 'decimal' } } }}
										/>
										<DatePicker
											label={`${t.common.date} *`}
											value={formik.values.date ? parseISO(formik.values.date) : null}
											onChange={(date) => void formik.setFieldValue('date', date ? format(date, 'yyyy-MM-dd') : '')}
											disabled={isLoading}
											slotProps={{
												textField: {
													size: 'small',
													fullWidth: true,
													onBlur: formik.handleBlur('date'),
													error: formik.submitCount > 0 && Boolean(formik.errors.date),
													helperText: formik.submitCount > 0 ? (formik.errors.date ?? '') : '',
													slotProps: {
														input: {
															startAdornment: (
																<InputAdornment position="start">
																	<CalendarMonthIcon fontSize="small" />
																</InputAdornment>
															),
														},
													},
												},
											}}
										/>
									</Stack>
									<FormControlLabel
										control={
											<Checkbox
												checked={formik.values.frais_de_service}
												onChange={(e) => {
													const checked = e.target.checked;
													void formik.setFieldValue('frais_de_service', checked);
													if (!checked) {
														void formik.setFieldValue('frais_de_service_valeur', '');
														void formik.setFieldValue('frais_de_service_type', 'fixed');
													}
												}}
											/>
										}
										label={t.expenses.serviceFee}
									/>
									{formik.values.frais_de_service && (
										<Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
											<CustomTextInput
												theme={inputTheme}
												id="frais_de_service_valeur"
												type="text"
												size="small"
												label={`${t.expenses.serviceFeeValue} *`}
												value={formik.values.frais_de_service_valeur ?? ''}
												onChange={(e: ChangeEvent<HTMLInputElement>) => {
													if (/^(0|[1-9]\d*)?([.,]\d*)?$/.test(e.target.value))
														void formik.setFieldValue('frais_de_service_valeur', e.target.value);
												}}
												onBlur={formik.handleBlur('frais_de_service_valeur')}
												error={formik.submitCount > 0 && Boolean(formik.errors.frais_de_service_valeur)}
												helperText={formik.submitCount > 0 ? (formik.errors.frais_de_service_valeur ?? '') : ''}
												fullWidth
												startIcon={<AttachMoneyIcon fontSize="small" />}
												slotProps={{ input: { inputProps: { inputMode: 'decimal' } } }}
											/>
											<CustomAutoCompleteSelect
												id="frais_de_service_type"
												size="small"
												noOptionsText={t.common.noOptions}
												label={`${t.expenses.serviceFeeType} *`}
												items={serviceFeeTypeItems}
												theme={inputTheme}
												value={selectedServiceFeeType}
												fullWidth
												onChange={(_, newVal) => {
													void formik.setFieldValue(
														'frais_de_service_type',
														(newVal?.code ?? 'fixed') as ServiceFeeType,
													);
												}}
												onBlur={formik.handleBlur('frais_de_service_type')}
												error={formik.submitCount > 0 && Boolean(formik.errors.frais_de_service_type)}
												helperText={formik.submitCount > 0 ? (formik.errors.frais_de_service_type ?? '') : ''}
												startIcon={<PercentIcon fontSize="small" />}
											/>
										</Stack>
									)}
								</Stack>
							</CardContent>
						</Card>

						{/* Category Info */}
						<Card elevation={2} sx={{ borderRadius: 2 }}>
							<CardContent sx={{ p: 3 }}>
								<Stack
									direction="row"
									spacing={2}
									sx={{
										alignItems: 'center',
										mb: 2,
									}}
								>
									<CategoryIcon color="primary" />
									<Typography
										variant="h6"
										sx={{
											fontWeight: 700,
										}}
									>
										{t.expenses.categoryInfo}
									</Typography>
								</Stack>
								<Divider sx={{ mb: 3 }} />
								<Stack spacing={2.5}>
									<CustomAutoCompleteSelect
										id="category"
										disabled={Boolean(quote)}
										size="small"
										noOptionsText={t.categories.noCategoryFound}
										label={t.common.category}
										items={categoryItems}
										theme={inputTheme}
										value={selectedCategory}
										fullWidth
										onChange={(_, newVal) => {
											void formik.setFieldValue('quote', null);
											void formik.setFieldValue('category', newVal ? Number(newVal.code) : '');
											void formik.setFieldValue('sous_categorie', '');
										}}
										onBlur={formik.handleBlur('category')}
										error={formik.submitCount > 0 && Boolean(formik.errors.category)}
										helperText={formik.submitCount > 0 ? ((formik.errors.category as string) ?? '') : ''}
										startIcon={<CategoryIcon fontSize="small" />}
										endIcon={
											<EntityCrudControls
												label={t.common.category.toLowerCase()}
												icon={<CategoryIcon fontSize="small" />}
												inputTheme={inputTheme}
												selectedItem={selectedCategory}
												disabled={Boolean(quote)}
												addEntity={({ data }) => createExpenseCategory({ data: { name: String(data.name ?? '') } })}
												editEntity={({ id: entityId, data }) =>
													updateExpenseCategory({ id: entityId, data: { name: String(data.name ?? '') } })
												}
												deleteEntity={({ id: entityId }) => deleteExpenseCategory({ id: entityId })}
												buildAddPayload={(name) => ({ name })}
												buildEditPayload={(name) => ({ name })}
												onAddSuccess={(newId) => {
													void formik.setFieldValue('quote', null);
													void formik.setFieldValue('category', newId);
													void formik.setFieldValue('sous_categorie', '');
												}}
												onDeleteSuccess={() => {
													void formik.setFieldValue('quote', null);
													void formik.setFieldValue('category', '');
													void formik.setFieldValue('sous_categorie', '');
													onSuccess(t.categories.categoryDeletedSuccess);
												}}
											/>
										}
									/>
									<CustomAutoCompleteSelect
										id="sous_categorie"
										disabled={Boolean(quote)}
										size="small"
										noOptionsText={t.expenses.noSubCategoryFound}
										label={t.expenses.subCategory}
										items={subCategoryItems}
										theme={inputTheme}
										value={selectedSubCategory}
										fullWidth
										onChange={(_, newVal) => {
											void formik.setFieldValue('quote', null);
											void formik.setFieldValue('sous_categorie', newVal ? Number(newVal.code) : '');
										}}
										onBlur={formik.handleBlur('sous_categorie')}
										error={formik.submitCount > 0 && Boolean(formik.errors.sous_categorie)}
										helperText={formik.submitCount > 0 ? ((formik.errors.sous_categorie as string) ?? '') : ''}
										startIcon={<CategoryIcon fontSize="small" />}
										endIcon={
											<EntityCrudControls
												label={t.expenses.subCategory.toLowerCase()}
												icon={<CategoryIcon fontSize="small" />}
												inputTheme={inputTheme}
												selectedItem={selectedSubCategory}
												addEntity={({ data }) =>
													createExpenseSubCategory({
														data: {
															name: String(data.name ?? ''),
															category: Number(data.category ?? formik.values.category),
														},
													})
												}
												editEntity={({ id: entityId, data }) =>
													updateExpenseSubCategory({
														id: entityId,
														data: {
															name: String(data.name ?? ''),
															category: Number(data.category ?? formik.values.category),
														},
													})
												}
												deleteEntity={({ id: entityId }) => deleteExpenseSubCategory({ id: entityId })}
												buildAddPayload={(name) => ({ name, category: Number(formik.values.category) })}
												buildEditPayload={(name) => ({ name, category: Number(formik.values.category) })}
												addValidationError={
													!formik.values.category
														? `${t.rawData.fieldLabels.expense.category}: ${t.validation.required}`
														: undefined
												}
												disabled={Boolean(quote)}
												onAddSuccess={(newId) => {
													void formik.setFieldValue('quote', null);
													void formik.setFieldValue('sous_categorie', newId);
												}}
												onDeleteSuccess={() => {
													void formik.setFieldValue('quote', null);
													void formik.setFieldValue('sous_categorie', '');
													onSuccess(t.expenses.subCategoryDeletedSuccess);
												}}
											/>
										}
									/>
									<CustomTextInput
										theme={inputTheme}
										id="element"
										type="text"
										size="small"
										label={t.expenses.element}
										value={formik.values.element}
										onChange={formik.handleChange('element')}
										onBlur={formik.handleBlur('element')}
										error={formik.submitCount > 0 && Boolean(formik.errors.element)}
										helperText={formik.submitCount > 0 ? (formik.errors.element ?? '') : ''}
										fullWidth
										startIcon={<NotesIcon fontSize="small" />}
									/>
									<AiAssistantControl
										value={formik.values.element}
										onApply={(value) => void formik.setFieldValue('element', value)}
										context="expense"
									/>
									<CustomAutoCompleteSelect
										id="supplier"
										disabled={Boolean(quote)}
										size="small"
										noOptionsText={t.suppliers.noSupplierFound}
										label={t.rawData.fieldLabels.expense.supplier}
										items={supplierItems}
										theme={inputTheme}
										value={selectedSupplier}
										fullWidth
										onChange={(_, newVal) => {
											const selected = suppliersData?.find((supplier) => String(supplier.id) === newVal?.code);
											void formik.setFieldValue('quote', null);
											void formik.setFieldValue('supplier', selected ? selected.id : '');
										}}
										onBlur={formik.handleBlur('supplier')}
										error={formik.submitCount > 0 && Boolean(formik.errors.supplier)}
										helperText={formik.submitCount > 0 ? ((formik.errors.supplier as string) ?? '') : ''}
										startIcon={<PersonIcon fontSize="small" />}
									/>
								</Stack>
							</CardContent>
						</Card>

						{/* Notes */}
						<Card elevation={2} sx={{ borderRadius: 2 }}>
							<CardContent sx={{ p: 3 }}>
								<Stack
									direction="row"
									spacing={2}
									sx={{
										alignItems: 'center',
										mb: 2,
									}}
								>
									<NotesIcon color="primary" />
									<Typography
										variant="h6"
										sx={{
											fontWeight: 700,
										}}
									>
										{t.common.notes}
									</Typography>
								</Stack>
								<Divider sx={{ mb: 3 }} />
								<CustomTextInput
									theme={inputTheme}
									id="notes"
									type="textarea"
									size="small"
									label={t.common.notes}
									value={formik.values.notes}
									onChange={formik.handleChange('notes')}
									onBlur={formik.handleBlur('notes')}
									error={formik.submitCount > 0 && Boolean(formik.errors.notes)}
									helperText={formik.submitCount > 0 ? (formik.errors.notes ?? '') : ''}
									fullWidth
									multiline
									rows={3}
									startIcon={<NotesIcon fontSize="small" />}
								/>
								<AiAssistantControl
									value={formik.values.notes}
									onApply={(value) => void formik.setFieldValue('notes', value)}
									context="expense"
								/>
							</CardContent>
						</Card>

						<ExpenseAttachmentsFormSection
							id={id}
							queuedAttachments={queuedAttachments}
							setQueuedAttachments={setQueuedAttachments}
						/>

						<Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2, pt: 2 }}>
							{onCancel && (
								<Button variant="outlined" onClick={onCancel} disabled={isLoading}>
									{t.common.cancel}
								</Button>
							)}
							<PrimaryLoadingButton
								buttonText={isEditMode ? t.common.update : t.expenses.newExpense}
								loading={isPending}
								active={!isPending}
								type="submit"
								startIcon={isEditMode ? <EditIcon /> : <AddIcon />}
								onClick={(e: MouseEvent<HTMLButtonElement>) => {
									if (!formik.isValid) {
										e.preventDefault();
										formik.handleSubmit();
										onError(t.users.fixValidationErrors);
										const scrollContainer = onCancel ? e.currentTarget.closest('.MuiDialogContent-root') : window;
										scrollContainer?.scrollTo({ top: 0, behavior: 'smooth' });
									}
								}}
								cssClass={Styles.submitButton}
							/>
						</Box>
					</Stack>
				</form>
			</Stack>
		</LocalizationProvider>
	);
};

const ExpenseFormClient: FC<SessionProps & { id?: number }> = ({ session, id }) => {
	const token = useInitAccessToken(session);
	const { t } = useLanguage();
	const title = id !== undefined ? t.expenses.editExpense : t.expenses.newExpense;

	return (
		<Stack
			direction="column"
			spacing={2}
			className={Styles.flexRootStack}
			sx={{
				mt: '48px',
			}}
		>
			<NavigationBar title={title}>
				<Protected permission={id !== undefined ? 'can_edit' : 'can_create'}>
					<ExpenseFormContent token={token} id={id} />
				</Protected>
			</NavigationBar>
		</Stack>
	);
};

export default ExpenseFormClient;
