import PageLayout from '@/components/layout/PageLayout';
import RegistrationForm from '@/components/RegistrationForm';

const Index = () => {
  return (
    <PageLayout 
      title="Database Registration" 
      subtitle="Register new entries or upload data in bulk"
    >
      <RegistrationForm />
    </PageLayout>
  );
};

export default Index;
