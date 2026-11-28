import { BrandMark } from '@/components/shell/BrandMark';

export default function AuthLayout({ children }: LayoutProps<'/'>) {
  return (
    <main className="auth">
      <div className="auth-box">
        <BrandMark size={48} />
        {children}
      </div>
    </main>
  );
}
