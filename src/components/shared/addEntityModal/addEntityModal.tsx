'use client';

import { runAsyncWithErrorHandler } from '@/utils/runWithCleanup';
import { useEffect, useRef, type FC, type ReactNode } from 'react';
import { useFormik } from 'formik';
import { Box, Button, Modal, Typography } from '@mui/material';
import type { Theme } from '@mui/material/styles';
import type { ApiErrorResponseType } from '@/types/_initTypes';
import CustomTextInput from '@/components/formikElements/customTextInput/customTextInput';
import { useLanguage } from '@/utils/hooks';

type AddEntityModalProps = {
	open: boolean;
	setOpen: (val: boolean) => void;
	label: string;
	icon: ReactNode;
	inputTheme: Theme;
	mutationFn: (args: {
		data: Record<string, number | string>;
	}) => Promise<unknown> & { unwrap?: () => Promise<unknown> };
	onSuccess?: (newEntityId: number) => void;
	validationError?: string;
	buildPayload?: (name: string) => Record<string, number | string>;
};

const getMutationErrorMessage = (error: unknown, fallback: string): string => {
	const payload =
		(error as { error?: ApiErrorResponseType; data?: ApiErrorResponseType }).error ??
		(error as { error?: ApiErrorResponseType; data?: ApiErrorResponseType }).data ??
		(error as ApiErrorResponseType);

	if (payload?.details && typeof payload.details === 'object') {
		const detailsValues = Object.values(payload.details);
		if (detailsValues.length > 0) {
			const firstError = detailsValues[0];
			return String(Array.isArray(firstError) ? firstError[0] : firstError);
		}
	}

	return fallback;
};

const AddEntityModal: FC<AddEntityModalProps> = ({
	open,
	setOpen,
	label,
	icon,
	inputTheme,
	mutationFn,
	onSuccess,
	buildPayload,
	validationError,
}) => {
	const { t } = useLanguage();
	const formRef = useRef<HTMLFormElement>(null);
	const formik = useFormik({
		initialValues: { name: '', globalError: '', category: '' },
		validate: ({ name }) => ({
			...(!name.trim() ? { name: `${label} ${t.validation.required}` } : {}),
			...(validationError ? { category: validationError } : {}),
		}),
		onSubmit: async ({ name }, { setFieldError }) => {
			await runAsyncWithErrorHandler(
				async () => {
					const request = mutationFn({ data: buildPayload ? buildPayload(name.trim()) : { name: name.trim() } });
					const response = (typeof request.unwrap === 'function' ? await request.unwrap() : await request) as {
						data?: { id?: number };
						id?: number;
					};
					handleClose();
					const newId = response?.data?.id ?? response?.id;
					if (typeof newId === 'number') onSuccess?.(newId);
				},
				async (mutationError) => {
					setFieldError('globalError', getMutationErrorMessage(mutationError, `${t.common.add} ${label}`));
				},
			);
		},
	});
	const error =
		formik.submitCount > 0
			? [formik.errors.name, formik.errors.category, formik.errors.globalError].filter(Boolean).join(' ')
			: '';
	useEffect(() => {
		if (formik.submitCount > 0 && !formik.isSubmitting && error)
			formRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' });
	}, [formik.submitCount, formik.isSubmitting, error]);
	const handleClose = () => {
		setOpen(false);
		formik.resetForm();
	};

	return (
		<Modal open={open} onClose={handleClose} disableRestoreFocus>
			<Box
				component="form"
				ref={formRef}
				noValidate
				onSubmit={formik.handleSubmit}
				sx={{
					p: 3,
					bgcolor: 'background.paper',
					borderRadius: 2,
					maxWidth: 420,
					width: '90%',
					mx: 'auto',
					mt: '15vh',
					boxShadow: 24,
				}}
			>
				<Typography variant="h6" sx={{ mb: 2 }}>
					{`${t.common.add} ${label}`}
				</Typography>
				<CustomTextInput
					id={`new_${label}`}
					type="text"
					label={label}
					value={formik.values.name}
					onChange={formik.handleChange('name')}
					error={Boolean(error)}
					helperText={error ?? ''}
					fullWidth
					size="small"
					theme={inputTheme}
					startIcon={icon}
				/>
				<Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2, gap: 1 }}>
					<Button onClick={handleClose}>{t.common.cancel}</Button>
					<Button variant="contained" type="submit" disabled={formik.isSubmitting}>
						{t.common.add}
					</Button>
				</Box>
			</Box>
		</Modal>
	);
};

export default AddEntityModal;
