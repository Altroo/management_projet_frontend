import { type ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import CompanyProfileClient from './company-profile';

const updateCompanyProfile = jest.fn();
const unwrap = jest.fn();
const onSuccess = jest.fn();
const mockCompanyData = {
	id: 1,
	raison_sociale: 'E.B.H Gestion Projet',
	logo_url: null,
	logo_cropped_url: null,
	adresse: 'Casablanca',
	telephone: null,
	email: null,
	site_web: null,
	ICE: null,
	registre_de_commerce: null,
	numero_du_compte: null,
	identifiant_fiscal: null,
	CNSS: null,
};

jest.mock('@/components/formikElements/customSquareImageUploading/customSquareImageUploading', () => ({
	__esModule: true,
	default: () => <div data-testid="company-logo-cropper" />,
}));

jest.mock('@/components/layouts/navigationBar/navigationBar', () => ({
	__esModule: true,
	default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/components/layouts/protected/protected', () => ({
	Protected: ({ children, permission }: { children: ReactNode; permission?: string }) => (
		<div data-testid="company-profile-protected" data-permission={permission}>
			{children}
		</div>
	),
}));
jest.mock('@/contexts/InitContext', () => ({ useInitAccessToken: () => 'token' }));
jest.mock('@/store/services/project', () => ({
	useGetCompanyProfileQuery: () => ({
		data: mockCompanyData,
		isLoading: false,
		error: undefined,
	}),
	useUpdateCompanyProfileMutation: () => [updateCompanyProfile, { isLoading: false }],
}));
jest.mock('@/utils/hooks', () => ({
	useToast: () => ({ onSuccess, onError: jest.fn() }),
	useLanguage: () => ({
		t: {
			...jest.requireActual('@/translations/fr').fr,
			common: { save: 'Enregistrer' },
			companyProfile: {
				title: 'Profil société',
				description: 'Description',
				identity: 'Identité visuelle',
				contact: 'Coordonnées',
				legal: 'Informations légales',
				name: 'Raison sociale',
				logo: 'Logo',
				chooseLogo: 'Choisir un logo',
				removeLogo: 'Supprimer le logo',
				address: 'Adresse',
				phone: 'Téléphone',
				email: 'Email',
				website: 'Site web',
				commercialRegister: 'Registre de commerce',
				bankAccount: 'RIB Compte',
				fiscalId: 'Identifiant fiscal',
				saveSuccess: 'Profil enregistré',
				saveError: 'Erreur',
			},
		},
	}),
}));

describe('CompanyProfileClient', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		unwrap.mockResolvedValue({});
		updateCompanyProfile.mockReturnValue({ unwrap });
	});

	it('loads and submits the staff-managed report identity', async () => {
		render(<CompanyProfileClient />);
		expect(screen.getByTestId('company-profile-protected')).toHaveAttribute('data-permission', 'is_staff');
		expect(screen.getByTestId('company-logo-cropper')).toBeInTheDocument();
		expect(screen.getByDisplayValue('E.B.H Gestion Projet')).toBeInTheDocument();
		const companyNameLabel = screen.getByText('Raison sociale', { selector: 'label' });
		expect(companyNameLabel).toHaveTextContent(/^Raison sociale\s*\*$/);
		const companyNameInput = screen.getByRole('textbox', { name: 'Raison sociale' });
		fireEvent.change(companyNameInput, { target: { value: 'Nouvelle Société' } });
		fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

		await waitFor(() => expect(updateCompanyProfile).toHaveBeenCalledTimes(1));
		const formData = updateCompanyProfile.mock.calls[0][0] as FormData;
		expect(formData.get('raison_sociale')).toBe('Nouvelle Société');
		expect(formData.get('adresse')).toBe('Casablanca');
		await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('Profil enregistré'));
	});
});

test('blank company name keeps Save enabled and shows Formik errors without saving', async () => {
	jest.clearAllMocks();
	jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
	render(<CompanyProfileClient />);
	fireEvent.change(screen.getByRole('textbox', { name: 'Raison sociale' }), { target: { value: '' } });
	const save = screen.getByRole('button', { name: 'Enregistrer' });
	expect(save).toBeEnabled();
	fireEvent.click(save);
	await waitFor(() => expect(screen.getAllByText('Ce champ est obligatoire.').length).toBeGreaterThan(0));
	expect(updateCompanyProfile).not.toHaveBeenCalled();
	expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
});
