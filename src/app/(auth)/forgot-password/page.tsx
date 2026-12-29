import { ForgotPasswordForm } from '@/core/auth/forms';
import { definePublicPage } from '@/core/context/define-page';

export default definePublicPage({ because: 'people who lost their password cannot sign in' }, () => <ForgotPasswordForm />);
