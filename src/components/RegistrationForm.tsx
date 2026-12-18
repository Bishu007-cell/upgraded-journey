import { useState, FormEvent } from 'react';
import { User, Mail, Phone, GraduationCap, Building2, Calendar, Briefcase } from 'lucide-react';
import FormField from './form/FormField';
import FormInput from './form/FormInput';
import FormSelect from './form/FormSelect';
import FileUpload from './form/FileUpload';
import { useApiErrorHandler } from '@/hooks/useApiErrorHandler';

interface FormData {
  fullName: string;
  email: string;
  phoneNumber: string;
  sex: string;
  educationLevel: string;
  educationPlace: string;
  age: string;
  yearOfService: string;
}

interface FormErrors {
  [key: string]: string;
}

const RegistrationForm = () => {
  const { handleError, handleSuccess } = useApiErrorHandler();

  const [formData, setFormData] = useState<FormData>({
    fullName: '',
    email: '',
    phoneNumber: '',
    sex: '',
    educationLevel: '',
    educationPlace: '',
    age: '',
    yearOfService: '',
  });

  const [errors, setErrors] = useState<FormErrors>({});
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [isSubmitted, setIsSubmitted] = useState(false);

  // Placeholder options (will be dynamic from backend later)
  const sexOptions = [
    { value: 'male', label: 'Male' },
    { value: 'female', label: 'Female' },
  ];

  const educationLevelOptions = [
    { value: 'degree', label: 'Degree' },
    { value: 'masters', label: 'Masters' },
    { value: 'phd', label: 'PhD' },
  ];

  const yearOfServiceOptions = Array.from({ length: 40 }, (_, i) => ({
    value: String(i + 1),
    label: `${i + 1} ${i === 0 ? 'year' : 'years'}`,
  }));

  const handleChange = (field: keyof FormData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    // Clear error when user starts typing
    if (errors[field]) {
      setErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors[field];
        return newErrors;
      });
    }
  };

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {};

    if (!formData.fullName.trim()) {
      newErrors.fullName = 'Full name is required';
    }

    if (!formData.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = 'Please enter a valid email address';
    }

    if (!formData.phoneNumber.trim()) {
      newErrors.phoneNumber = 'Phone number is required';
    }

    if (!formData.sex) {
      newErrors.sex = 'Please select your sex';
    }

    if (!formData.educationLevel) {
      newErrors.educationLevel = 'Education level is required';
    }

    if (!formData.educationPlace.trim()) {
      newErrors.educationPlace = 'Education place is required';
    }

    if (!formData.age) {
      newErrors.age = 'Age is required';
    } else if (parseInt(formData.age) < 18 || parseInt(formData.age) > 100) {
      newErrors.age = 'Please enter a valid age (18-100)';
    }

    if (!formData.yearOfService) {
      newErrors.yearOfService = 'Year of service is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (validateForm()) {
      try {
        const token = localStorage.getItem('auth_token');
        if (!token) {
          handleError({ message: 'Please login first' }, 'Authentication Required');
          setTimeout(() => window.location.href = '/auth', 1500);
          return;
        }

        // Import API dynamically
        const { registrationAPI } = await import('../services/api');

        // Submit to backend
        const response = await registrationAPI.create(token, {
          fullName: formData.fullName,
          email: formData.email,
          phoneNumber: formData.phoneNumber,
          sex: formData.sex,
          educationLevel: formData.educationLevel,
          educationPlace: formData.educationPlace,
          age: parseInt(formData.age),
          yearOfService: parseInt(formData.yearOfService),
        });

        if (response.success) {
          // Check if it's a duplicate entry
          if (response.isDuplicate) {
            handleError(
              {
                message: `This registration already exists in the database with identical information (same name, email, phone, education details, age, and year of service). Entry was skipped.`,
                code: 'DUPLICATE_ENTRY'
              },
              'Duplicate Entry Detected'
            );

            // Reset form after showing duplicate message
            setTimeout(() => {
              setFormData({
                fullName: '',
                email: '',
                phoneNumber: '',
                sex: '',
                educationLevel: '',
                educationPlace: '',
                age: '',
                yearOfService: '',
              });
              setErrors({});
            }, 2000);
            return;
          }

          handleSuccess(
            `Registration for ${formData.fullName} created successfully!`,
            'Success'
          );
          setIsSubmitted(true);

          // Reset form after 2 seconds
          setTimeout(() => {
            setFormData({
              fullName: '',
              email: '',
              phoneNumber: '',
              sex: '',
              educationLevel: '',
              educationPlace: '',
              age: '',
              yearOfService: '',
            });
            setErrors({});
            setIsSubmitted(false);
          }, 2000);
        }
      } catch (error: any) {
        console.error('Registration error:', error);
        handleError(error, 'Failed to create registration');
      }
    } else {
      // Show validation errors in toast
      const errorFields = Object.keys(errors);
      if (errorFields.length > 0) {
        handleError({
          message: 'Please fix the validation errors',
          details: errorFields.map(field => ({
            field,
            message: errors[field]
          }))
        }, 'Validation Error');
      }
    }
  };

  const handleBulkUpload = async () => {
    if (!uploadedFile) {
      handleError({ message: 'Please select a file first' }, 'No File Selected');
      return;
    }

    try {
      const token = localStorage.getItem('auth_token');
      if (!token) {
        handleError({ message: 'Please login first' }, 'Authentication Required');
        setTimeout(() => window.location.href = '/auth', 1500);
        return;
      }

      // Import API dynamically
      const { uploadAPI } = await import('../services/api');

      const response = await uploadAPI.bulkUpload(token, uploadedFile);

      if (response.success) {
        const { summary } = response;

        // Build detailed message
        let message = `Bulk upload completed!\n\n`;
        message += `Total records: ${summary.total}\n`;
        message += `✅ Successfully added: ${summary.processed}\n`;

        if (summary.duplicates > 0) {
          message += `⚠️  Duplicates skipped: ${summary.duplicates}\n`;
        }

        if (summary.failed > 0) {
          message += `❌ Failed: ${summary.failed}\n`;
        }

        // Determine if we should show as error or success
        if (summary.failed > 0) {
          // Show as error if there are actual failures
          const errorDetails = summary.errors.slice(0, 5).map((e: any) =>
            `Row ${e.row}: ${e.error}`
          );

          handleError({
            message,
            details: errorDetails.map((detail: string) => ({
              field: 'Error',
              message: detail
            }))
          }, 'Bulk Upload Completed with Errors');
        } else if (summary.duplicates > 0) {
          // Show as warning if only duplicates
          const duplicateDetails = summary.duplicateEntries?.slice(0, 5).map((e: any) =>
            `Row ${e.row}: ${e.data.email || 'Unknown'} - ${e.message}`
          ) || [];

          handleError({
            message,
            details: duplicateDetails.map((detail: string) => ({
              field: 'Duplicate',
              message: detail
            }))
          }, 'Bulk Upload - Duplicates Skipped');
        } else {
          // All successful
          handleSuccess(
            `Successfully processed all ${summary.total} records from ${uploadedFile.name}!`,
            'Bulk Upload Complete'
          );
        }

        // Clear the file
        setUploadedFile(null);
      }
    } catch (error: any) {
      console.error('Bulk upload error:', error);
      handleError(error, 'Bulk Upload Failed');
    }
  };

  return (
    <div className="grid lg:grid-cols-3 gap-8">
      {/* Main Form */}
      <div className="lg:col-span-2">
        <div className="card-elevated">
          <div className="mb-8">
            <h2 className="text-xl font-semibold text-foreground">Personal Information</h2>
            <p className="text-muted-foreground mt-1">Enter your details to register in the database</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid md:grid-cols-2 gap-6">
              {/* Full Name */}
              <FormField label="Full Name" htmlFor="fullName" error={errors.fullName} required>
                <div className="relative">
                  <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <FormInput
                    id="fullName"
                    type="text"
                    placeholder="Enter your full name"
                    value={formData.fullName}
                    onChange={(e) => handleChange('fullName', e.target.value)}
                    hasError={!!errors.fullName}
                    className="pl-12"
                  />
                </div>
              </FormField>

              {/* Email */}
              <FormField label="Email" htmlFor="email" error={errors.email} required>
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <FormInput
                    id="email"
                    type="email"
                    placeholder="Enter your email"
                    value={formData.email}
                    onChange={(e) => handleChange('email', e.target.value)}
                    hasError={!!errors.email}
                    className="pl-12"
                  />
                </div>
              </FormField>

              {/* Phone Number */}
              <FormField label="Phone Number" htmlFor="phoneNumber" error={errors.phoneNumber} required>
                <div className="relative">
                  <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <FormInput
                    id="phoneNumber"
                    type="tel"
                    placeholder="Enter your phone number"
                    value={formData.phoneNumber}
                    onChange={(e) => handleChange('phoneNumber', e.target.value)}
                    hasError={!!errors.phoneNumber}
                    className="pl-12"
                  />
                </div>
              </FormField>

              {/* Sex */}
              <FormField label="Sex" htmlFor="sex" error={errors.sex} required>
                <FormSelect
                  id="sex"
                  value={formData.sex}
                  onChange={(e) => handleChange('sex', e.target.value)}
                  options={sexOptions}
                  placeholder="Select your sex"
                  hasError={!!errors.sex}
                />
              </FormField>

              {/* Education Level */}
              <FormField label="Education Level" htmlFor="educationLevel" error={errors.educationLevel} required>
                <div className="relative">
                  <GraduationCap className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground pointer-events-none z-10" />
                  <FormSelect
                    id="educationLevel"
                    value={formData.educationLevel}
                    onChange={(e) => handleChange('educationLevel', e.target.value)}
                    options={educationLevelOptions}
                    placeholder="Select education level"
                    hasError={!!errors.educationLevel}
                    className="pl-12"
                  />
                </div>
              </FormField>

              {/* Education Place */}
              <FormField label="Education Place" htmlFor="educationPlace" error={errors.educationPlace} required>
                <div className="relative">
                  <Building2 className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <FormInput
                    id="educationPlace"
                    type="text"
                    placeholder="Enter institution name"
                    value={formData.educationPlace}
                    onChange={(e) => handleChange('educationPlace', e.target.value)}
                    hasError={!!errors.educationPlace}
                    className="pl-12"
                  />
                </div>
              </FormField>

              {/* Age */}
              <FormField label="Age" htmlFor="age" error={errors.age} required>
                <div className="relative">
                  <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <FormInput
                    id="age"
                    type="number"
                    placeholder="Enter your age"
                    value={formData.age}
                    onChange={(e) => handleChange('age', e.target.value)}
                    hasError={!!errors.age}
                    min="18"
                    max="100"
                    className="pl-12"
                  />
                </div>
              </FormField>

              {/* Year of Service */}
              <FormField label="Year of Service" htmlFor="yearOfService" error={errors.yearOfService} required>
                <div className="relative">
                  <Briefcase className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground pointer-events-none z-10" />
                  <FormSelect
                    id="yearOfService"
                    value={formData.yearOfService}
                    onChange={(e) => handleChange('yearOfService', e.target.value)}
                    options={yearOfServiceOptions}
                    placeholder="Select years of service"
                    hasError={!!errors.yearOfService}
                    className="pl-12"
                  />
                </div>
              </FormField>
            </div>

            {/* Submit Button */}
            <div className="pt-4">
              <button
                type="submit"
                className="btn-primary w-full md:w-auto min-w-[200px]"
              >
                {isSubmitted ? (
                  <span className="flex items-center gap-2">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    Submitted!
                  </span>
                ) : (
                  'Submit Registration'
                )}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Bulk Upload Section */}
      <div className="lg:col-span-1">
        <div className="card-elevated sticky top-8">
          <div className="mb-6">
            <h2 className="text-xl font-semibold text-foreground">Bulk Upload</h2>
            <p className="text-muted-foreground mt-1 text-sm">Upload an Excel file with multiple records</p>
          </div>

          <FileUpload
            onFileSelect={setUploadedFile}
            selectedFile={uploadedFile}
          />

          {uploadedFile && (
            <div className="mt-6">
              <button
                type="button"
                onClick={handleBulkUpload}
                className="btn-primary w-full"
              >
                Process Upload
              </button>
            </div>
          )}

          <div className="mt-6 p-4 bg-muted rounded-lg">
            <p className="text-sm text-muted-foreground">
              <strong className="text-foreground">Template columns:</strong><br />
              Full Name, Email, Phone, Sex, Education Level, Education Place, Age, Year of Service
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RegistrationForm;
