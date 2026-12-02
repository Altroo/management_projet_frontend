import { createRef } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import ProjectRealBudgetCard, { type ProjectRealBudgetCardHandle } from './projectRealBudget';
import ProjectPaymentScheduleCard from '../projectPaymentSchedule/projectPaymentSchedule';
import { fr } from '@/translations/fr';

const createEntry = jest.fn();
const createSchedule = jest.fn();
const refetch = jest.fn().mockResolvedValue({});
const onError = jest.fn();
const onSuccess = jest.fn();
jest.mock('@/utils/hooks', () => ({
	useLanguage: () => ({ t: fr }),
	useToast: () => ({ onError, onSuccess }),
}));
jest.mock('@/store/services/project', () => ({
	useGetRealBudgetEntriesQuery: () => ({ data: [], isLoading: false, refetch }),
	useCreateRealBudgetEntryMutation: () => [createEntry],
	useDeleteRealBudgetEntryMutation: () => [jest.fn()],
	useGetPaymentSchedulesQuery: () => ({ data: [], isLoading: false }),
	useCreatePaymentScheduleMutation: () => [createSchedule],
	useDeletePaymentScheduleMutation: () => [jest.fn()],
}));
jest.mock('@/components/shared/aiAssistantControl/aiAssistantControl', () => ({
	__esModule: true,
	default: () => null,
}));
jest.mock('@/components/shared/paginatedDataGrid/useDataGridPagination', () => ({
	useDataGridPagination: () => [{ page: 0, pageSize: 5 }, jest.fn()],
}));

beforeEach(() => {
	jest.clearAllMocks();
	jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
	HTMLElement.prototype.scrollIntoView = jest.fn();
	createEntry.mockReturnValue({ unwrap: () => Promise.resolve({}) });
	createSchedule.mockReturnValue({ unwrap: () => Promise.resolve({}) });
});
const renderBudget = (props: React.ComponentProps<typeof ProjectRealBudgetCard> = {}) =>
	render(
		<LocalizationProvider dateAdapter={AdapterDateFns}>
			<ProjectRealBudgetCard editable {...props} />
		</LocalizationProvider>,
	);
const fillBudget = () => {
	fireEvent.change(screen.getByRole('textbox', { name: 'Étape *' }), { target: { value: 'Construction' } });
	fireEvent.change(screen.getByRole('textbox', { name: 'Facturé au client *' }), { target: { value: '10,50' } });
	fireEvent.change(screen.getByRole('textbox', { name: 'Payé fournisseur *' }), { target: { value: '0' } });
};

test('empty Add is enabled, reports required fields and scrolls without posting', async () => {
	const errorsChanged = jest.fn();
	renderBudget({ projectId: 8, onValidationErrorsChange: errorsChanged });
	const add = screen.getByRole('button', { name: 'Ajouter' });
	expect(add).toBeEnabled();
	fireEvent.click(add);
	await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(fr.validation.required));
	expect(screen.getByRole('textbox', { name: 'Étape *' })).toHaveAttribute('aria-invalid', 'true');
	expect(errorsChanged).toHaveBeenLastCalledWith(expect.objectContaining({ stage: fr.validation.required }));
	expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
	expect(createEntry).not.toHaveBeenCalled();
	expect(add).toBeEnabled();
});

test('valid edit-mode row saves normalized comma amounts and accepts zero', async () => {
	renderBudget({ projectId: 8 });
	fillBudget();
	fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
	await waitFor(() => expect(createEntry).toHaveBeenCalledTimes(1));
	expect(createEntry).toHaveBeenCalledWith({
		data: expect.objectContaining({
			project: 8,
			stage: 'Construction',
			montant_client: '10.50',
			montant_fournisseur: '0',
		}),
	});
	await waitFor(() => expect(screen.getByRole('textbox', { name: 'Étape *' })).toHaveValue(''));
	expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('new-project rows queue once, and an untouched draft does not block project save', async () => {
	const ref = createRef<ProjectRealBudgetCardHandle>();
	const setQueuedEntries = jest.fn();
	renderBudget({ ref, setQueuedEntries });
	await act(async () => {
		expect(await ref.current!.submitDraft()).toEqual({ status: 'empty' });
	});
	fillBudget();
	const add = screen.getByRole('button', { name: 'Ajouter' });
	fireEvent.click(add);
	fireEvent.click(add);
	await waitFor(() => expect(setQueuedEntries).toHaveBeenCalledTimes(1));
	expect(setQueuedEntries.mock.calls[0][0]([])).toEqual([
		expect.objectContaining({ stage: 'Construction', montant_client: '10,50' }),
	]);
	expect(createEntry).not.toHaveBeenCalled();
});

test('malformed amounts are explained and never sent to the API', async () => {
	renderBudget({ projectId: 8 });
	fillBudget();
	fireEvent.change(screen.getByRole('textbox', { name: 'Facturé au client *' }), { target: { value: ',' } });
	fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
	await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(fr.quotes.invalidAmount));
	expect(createEntry).not.toHaveBeenCalled();
});

test('failed saves keep the draft, explain the error, and allow retry', async () => {
	createEntry.mockReturnValueOnce({ unwrap: () => Promise.reject({ data: { detail: 'Budget rejected' } }) });
	renderBudget({ projectId: 8 });
	fillBudget();
	fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
	await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
	expect(screen.getByRole('textbox', { name: 'Étape *' })).toHaveValue('Construction');
	expect(screen.getByRole('button', { name: 'Ajouter' })).toBeEnabled();
	fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
	await waitFor(() => expect(createEntry).toHaveBeenCalledTimes(2));
});

test('payment Add is enabled, validates on click, and saves after correction', async () => {
	render(<ProjectPaymentScheduleCard editable projectId={8} />);
	const add = screen.getByRole('button', { name: fr.paymentSchedules.addSchedule });
	expect(add).toBeEnabled();
	fireEvent.click(add);
	await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
	expect(createSchedule).not.toHaveBeenCalled();
	expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalled();
	fireEvent.change(screen.getByLabelText(fr.common.dueDate), { target: { value: '2026-12-02' } });
	fireEvent.change(screen.getByLabelText(fr.common.expectedAmount), { target: { value: '12,50' } });
	fireEvent.change(screen.getByLabelText(fr.common.description), { target: { value: 'Payment' } });
	fireEvent.click(add);
	await waitFor(() =>
		expect(createSchedule).toHaveBeenCalledWith({ data: expect.objectContaining({ expected_amount: '12.50' }) }),
	);
});
