'use client';

// 1. IMPORTS - Modern React patterns
import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';          // Form handling library
import { zodResolver } from '@hookform/resolvers/zod'; // Zod integration
import { z } from 'zod';                            // Validation library
import { PlusCircle, Loader2 } from 'lucide-react'; // Icons

// 2. VALIDATION SCHEMA - Type-safe form validation
const transactionSchema = z.object({
  amount: z.string()
    .min(1, 'Amount is required')
    .refine(
      (val) => !isNaN(parseFloat(val)) && parseFloat(val) > 0,
      'Amount must be a positive number'
    ),
  type: z.enum(['INCOME', 'EXPENSE']),
  description: z.string().optional(),
  accountId: z.string().min(1, 'Account is required'),
  categoryId: z.string().min(1, 'Category is required'),
  date: z.string().min(1, 'Date is required')
});

// 3. TYPESCRIPT TYPES - Extract types from schema
type TransactionFormData = z.infer<typeof transactionSchema>;

// 4. INTERFACE DEFINITIONS - Define data structures
interface Account {
  id: string;
  name: string;
  provider: string;
  type: string;
}

interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
}

interface TransactionFormProps {
  onTransactionAdded: () => void; // Callback to refresh parent component
}

// 5. MAIN COMPONENT - React functional component
export default function TransactionForm({ onTransactionAdded }: TransactionFormProps) {
  
  // 6. STATE MANAGEMENT - Component state
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 7. FORM SETUP - React Hook Form configuration
  const {
    register,        // Register form fields
    handleSubmit,    // Form submission handler
    formState: { errors }, // Form validation errors
    reset,           // Reset form
    watch            // Watch form values
  } = useForm<TransactionFormData>({
    resolver: zodResolver(transactionSchema), // Use Zod for validation
    defaultValues: {
      type: 'EXPENSE',
      date: new Date().toISOString().split('T')[0] // Today's date
    }
  });

  const transactionType = watch('type'); // Watch transaction type for styling

  // 8. DATA FETCHING - useEffect for API calls
  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        // Parallel API calls for better performance
        const [accountsRes, categoriesRes] = await Promise.all([
          fetch('/api/accounts'),
          fetch('/api/categories')
        ]);

        if (accountsRes.ok && categoriesRes.ok) {
          const accountsData = await accountsRes.json();
          const categoriesData = await categoriesRes.json();
          setAccounts(accountsData);
          setCategories(categoriesData);
        }
      } catch (error) {
        console.error('Error fetching data:', error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, []); // Empty dependency array = run once on mount

  // 9. FORM SUBMISSION - Handle form submit
  const onSubmit = async (data: TransactionFormData) => {
    setIsSubmitting(true);
    try {
      const response = await fetch('/api/transactions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...data,
          amount: parseFloat(data.amount), // Convert string to number
          date: new Date(data.date).toISOString() // Convert to ISO string
        }),
      });

      if (response.ok) {
        reset(); // Clear form
        onTransactionAdded(); // Notify parent component
      } else {
        console.error('Error creating transaction');
      }
    } catch (error) {
      console.error('Error submitting transaction:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  // 10. LOADING STATE - Show loading spinner
  if (isLoading) {
    return (
      <div className="bg-white rounded-lg shadow-md p-6">
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
          <span className="ml-2 text-gray-600">Loading form...</span>
        </div>
      </div>
    );
  }

  // 11. RENDER JSX - Component UI
  return (
    <div className="bg-white rounded-lg shadow-md p-6">
      {/* Header */}
      <div className="flex items-center mb-6">
        <PlusCircle className="h-6 w-6 text-blue-600 mr-2" />
        <h2 className="text-xl font-semibold text-gray-800">Add Transaction</h2>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        
        {/* Transaction Type Radio Buttons */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Transaction Type
          </label>
          <div className="flex space-x-4">
            <label className="flex items-center">
              <input
                type="radio"
                value="INCOME"
                {...register('type')} // Register with React Hook Form
                className="mr-2 text-green-600"
              />
              <span className="text-sm text-gray-700">Income</span>
            </label>
            <label className="flex items-center">
              <input
                type="radio"
                value="EXPENSE"
                {...register('type')}
                className="mr-2 text-red-600"
              />
              <span className="text-sm text-gray-700">Expense</span>
            </label>
          </div>
        </div>

        {/* Amount Input */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Amount (£)
          </label>
          <input
            type="number"
            step="0.01"
            placeholder="0.00"
            {...register('amount')}
            className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 placeholder-gray-500 ${
              errors.amount ? 'border-red-500' : 'border-gray-300'
            }`}
          />
          {errors.amount && (
            <p className="text-red-500 text-sm mt-1">{errors.amount.message}</p>
          )}
        </div>

        {/* Description Input */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Description (Optional)
          </label>
          <input
            type="text"
            placeholder="e.g., Coffee at Starbucks"
            {...register('description')}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 placeholder-gray-500"
          />
        </div>

        {/* Account Dropdown */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Account
          </label>
          <select
            {...register('accountId')}
            className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 ${
              errors.accountId ? 'border-red-500' : 'border-gray-300'
            }`}
          >
            <option value="">Select account...</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name} ({account.provider})
              </option>
            ))}
          </select>
          {errors.accountId && (
            <p className="text-red-500 text-sm mt-1">{errors.accountId.message}</p>
          )}
        </div>

        {/* Category Dropdown */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Category
          </label>
          <select
            {...register('categoryId')}
            className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 ${
              errors.categoryId ? 'border-red-500' : 'border-gray-300'
            }`}
          >
            <option value="">Select category...</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.icon} {category.name}
              </option>
            ))}
          </select>
          {errors.categoryId && (
            <p className="text-red-500 text-sm mt-1">{errors.categoryId.message}</p>
          )}
        </div>

        {/* Date Input */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Date
          </label>
          <input
            type="date"
            {...register('date')}
            className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 ${
              errors.date ? 'border-red-500' : 'border-gray-300'
            }`}
          />
          {errors.date && (
            <p className="text-red-500 text-sm mt-1">{errors.date.message}</p>
          )}
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isSubmitting}
          className={`w-full py-2 px-4 rounded-md font-medium transition-colors ${
            transactionType === 'INCOME'
              ? 'bg-green-600 hover:bg-green-700 text-white'
              : 'bg-red-600 hover:bg-red-700 text-white'
          } ${isSubmitting ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          {isSubmitting ? (
            <div className="flex items-center justify-center">
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
              Adding Transaction...
            </div>
          ) : (
            `Add ${transactionType === 'INCOME' ? 'Income' : 'Expense'}`
          )}
        </button>
      </form>
    </div>
  );
}
