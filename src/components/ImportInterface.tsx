'use client';

import { useState, useEffect } from 'react';
import { Upload, X, Loader2, CheckCircle, AlertCircle } from 'lucide-react';

interface ImportInterfaceProps {
  onImportComplete: () => void;
}

type ImportType = 'AI_SPENDING' | 'ZOPA_CSV' | 'TRADING212_CSV' | null;

interface ImportResult {
  success: boolean;
  message: string;
  imported?: number;
}

interface PortfolioAccount {
  id: string;
  accountName: string;
  provider: string;
  accountType: string;
}

export default function ImportInterface({ onImportComplete }: ImportInterfaceProps) {
  const [activeModal, setActiveModal] = useState<ImportType>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  // AI Spending form data
  const [aiSpendingText, setAiSpendingText] = useState('');
  const [monthYear, setMonthYear] = useState(new Date().toISOString().slice(0, 7)); // YYYY-MM

  // File upload data
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  
  // Portfolio accounts for Trading 212 import
  const [portfolioAccounts, setPortfolioAccounts] = useState<PortfolioAccount[]>([]);
  const [selectedPortfolioId, setSelectedPortfolioId] = useState('');

  // Load portfolio accounts when component mounts
  useEffect(() => {
    const fetchPortfolioAccounts = async () => {
      try {
        const response = await fetch('/api/portfolios');
        if (response.ok) {
          const data = await response.json();
          // FIX: Extract portfolios array from the response
          setPortfolioAccounts(data.portfolios || []);
        }
      } catch (error) {
        console.error('Error fetching portfolio accounts:', error);
        setPortfolioAccounts([]); // Set empty array on error
      }
    };
    fetchPortfolioAccounts();
  }, []);

  const closeModal = () => {
    setActiveModal(null);
    setImportResult(null);
    setAiSpendingText('');
    setSelectedFile(null);
    setSelectedPortfolioId('');
  };

  const handleAISpendingImport = async () => {
    if (!aiSpendingText.trim()) return;

    setIsImporting(true);
    try {
      const lines = aiSpendingText.split('\n').filter(line => line.trim());
      const transactions = [];
      
      // Check if first line has headers
      const hasHeaders = lines[0] && lines[0].toLowerCase().includes('date') && lines[0].toLowerCase().includes('amount');
      const startIndex = hasHeaders ? 1 : 0;
      
      for (let i = startIndex; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        
        // Split by comma for CSV format
        const parts = line.split(',');
        
        if (parts.length >= 5) {
          // CSV format: Date,Amount,Type,Description,Category
          const [date, amount, type, description, category] = parts.map(p => p.trim());
          const numAmount = parseFloat(amount.replace(/[£,]/g, ''));
          
          if (!isNaN(numAmount) && date && category) {
            transactions.push({
              date: date,
              amount: numAmount,
              type: type.toUpperCase(),
              description: description,
              category: category
            });
          }
        }
      }

      console.log('Parsed transactions:', transactions);

      if (transactions.length === 0) {
        setImportResult({
          success: false,
          message: 'No valid transactions found. Make sure you have CSV format with headers: Date,Amount,Type,Description,Category'
        });
        return;
      }

      const response = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'AI_SPENDING',
          data: {
            monthYear,
            transactions,
            summary: {
              totalSpent: transactions.reduce((sum, t) => sum + t.amount, 0),
              transactionCount: transactions.length
            }
          }
        })
      });

      const result = await response.json();
      setImportResult(result);
      
      if (result.success) {
        setTimeout(() => {
          closeModal();
          onImportComplete();
        }, 2000);
      }
    } catch (error) {
      console.error('Import error:', error);
      setImportResult({
        success: false,
        message: 'Failed to parse spending data'
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleFileImport = async (type: 'ZOPA_CSV' | 'TRADING212_CSV') => {
    if (!selectedFile) return;
    
    // For Trading 212, require portfolio account selection
    if (type === 'TRADING212_CSV' && !selectedPortfolioId) {
      setImportResult({
        success: false,
        message: 'Please select a portfolio account'
      });
      return;
    }

    setIsImporting(true);
    try {
      const fileContent = await selectedFile.text();
      
      let importData;
      if (type === 'TRADING212_CSV') {
        // Parse Trading 212 CSV
        importData = {
          csvContent: fileContent,
          fileName: selectedFile.name,
          portfolioAccountId: selectedPortfolioId
        };
      } else {
        // Zopa CSV
        importData = {
          csvContent: fileContent,
          fileName: selectedFile.name
        };
      }
      
      const response = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          data: importData
        })
      });

      const result = await response.json();
      setImportResult(result);
      
      if (result.success) {
        setTimeout(() => {
          closeModal();
          onImportComplete();
        }, 2000);
      }
    } catch (error) {
      setImportResult({
        success: false,
        message: `Failed to import ${type === 'ZOPA_CSV' ? 'CSV' : 'Trading 212'} file`
      });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <>
      {/* Import Buttons */}
      <div className="bg-white rounded-lg shadow-md p-6 mb-8">
        <h2 className="text-xl font-semibold text-gray-800 mb-4 flex items-center">
          <Upload className="h-5 w-5 mr-2" />
          Quick Import
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          
          {/* AI Spending Import */}
          <button 
            onClick={() => setActiveModal('AI_SPENDING')}
            className="p-4 border-2 border-dashed border-gray-300 rounded-lg hover:border-blue-400 hover:bg-blue-50 transition-colors"
          >
            <div className="text-center">
              <Upload className="h-8 w-8 text-gray-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-gray-700">AI Spending Notes</p>
              <p className="text-xs text-gray-500">Paste monthly spending summary</p>
            </div>
          </button>

          {/* Zopa CSV Import */}
          <button 
            onClick={() => setActiveModal('ZOPA_CSV')}
            className="p-4 border-2 border-dashed border-gray-300 rounded-lg hover:border-green-400 hover:bg-green-50 transition-colors"
          >
            <div className="text-center">
              <Upload className="h-8 w-8 text-gray-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-gray-700">Zopa CSV</p>
              <p className="text-xs text-gray-500">Upload bank statement</p>
            </div>
          </button>

          {/* Trading 212 Import */}
          <button 
            onClick={() => setActiveModal('TRADING212_CSV')}
            className="p-4 border-2 border-dashed border-gray-300 rounded-lg hover:border-purple-400 hover:bg-purple-50 transition-colors"
          >
            <div className="text-center">
              <Upload className="h-8 w-8 text-gray-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-gray-700">Trading 212</p>
              <p className="text-xs text-gray-500">Upload portfolio CSV</p>
            </div>
          </button>
        </div>
      </div>

      {/* Modal Overlay */}
      {activeModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full max-h-[90vh] overflow-y-auto">
            
            {/* Modal Header */}
            <div className="flex justify-between items-center p-6 border-b">
              <h3 className="text-lg font-semibold text-gray-900">
                {activeModal === 'AI_SPENDING' && 'Import AI Spending Notes'}
                {activeModal === 'ZOPA_CSV' && 'Import Zopa CSV'}
                {activeModal === 'TRADING212_CSV' && 'Import Trading 212 Data'}
              </h3>
              <button
                onClick={closeModal}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6">
              
              {/* AI Spending Import */}
              {activeModal === 'AI_SPENDING' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Month/Year
                    </label>
                    <input
                      type="month"
                      value={monthYear}
                      onChange={(e) => setMonthYear(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-600"
                    />
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Spending Notes
                    </label>
                    <textarea
                      value={aiSpendingText}
                      onChange={(e) => setAiSpendingText(e.target.value)}
                      placeholder="Paste your CSV format data here:&#10;&#10;Date,Amount,Type,Description,Category&#10;2025-07-01,18.00,expense,Claude AI subscription,Bills"
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 h-40 resize-none font-mono text-sm text-gray-900 placeholder-gray-400"
                    />
                    <p className="text-xs text-gray-700 mt-1 font-medium">
                      Use CSV format: Date,Amount,Type,Description,Category (one transaction per line)
                    </p>
                    <p className="text-xs text-gray-500 mt-1">
                      Supports CSV format or simple "Category: £Amount - Description" format
                    </p>
                  </div>
                </div>
              )}

              {/* Zopa CSV Import */}
              {activeModal === 'ZOPA_CSV' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Select CSV File
                    </label>
                    <input
                      type="file"
                      accept=".csv"
                      onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-medium file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 text-gray-600"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Upload your Zopa CSV statement file
                    </p>
                  </div>
                  
                  {selectedFile && (
                    <div className="p-3 bg-gray-50 rounded-md">
                      <p className="text-sm text-gray-700">
                        Selected: {selectedFile.name}
                      </p>
                      <p className="text-xs text-gray-500">
                        Size: {(selectedFile.size / 1024).toFixed(1)} KB
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Trading 212 Import */}
              {activeModal === 'TRADING212_CSV' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Select Portfolio Account
                    </label>
                    <select
                      value={selectedPortfolioId}
                      onChange={(e) => setSelectedPortfolioId(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-400"
                    >
                      <option value="" className="text-gray-400">Choose portfolio account...</option>
                      {portfolioAccounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.accountName} ({account.provider} {account.accountType})
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-gray-500 mt-1">
                      Select which portfolio account to import data to
                    </p>
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Upload Trading 212 CSV
                    </label>
                    <input
                      type="file"
                      accept=".csv,.pdf,.json"
                      onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-medium file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 text-gray-600"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Upload CSV export from Trading 212 (supports both Invest and ISA account formats)
                    </p>
                  </div>
                  
                  {selectedFile && (
                    <div className="p-3 bg-gray-50 rounded-md">
                      <p className="text-sm text-gray-700">
                        Selected: {selectedFile.name}
                      </p>
                      <p className="text-xs text-gray-500">
                        Size: {(selectedFile.size / 1024).toFixed(1)} KB
                      </p>
                      <p className="text-xs text-gray-500">
                        Type: {selectedFile.name.endsWith('.csv') ? 'CSV Export' : 'PDF/JSON Data'}
                      </p>
                    </div>
                  )}
                  
                  <div className="p-3 bg-blue-50 rounded-md">
                    <p className="text-sm text-blue-700 font-medium">How to export from Trading 212:</p>
                    <ol className="text-xs text-blue-600 mt-1 list-decimal list-inside space-y-1">
                      <li>Go to Trading 212 → History → Export</li>
                      <li>Select date range and account (Invest/ISA)</li>
                      <li>Choose "CSV" format</li>
                      <li>Download and upload here</li>
                    </ol>
                  </div>
                </div>
              )}

              {/* Import Result */}
              {importResult && (
                <div className={`mt-4 p-3 rounded-md flex items-center ${
                  importResult.success ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
                }`}>
                  {importResult.success ? (
                    <CheckCircle className="h-5 w-5 mr-2" />
                  ) : (
                    <AlertCircle className="h-5 w-5 mr-2" />
                  )}
                  <div>
                    <p className="text-sm font-medium">{importResult.message}</p>
                    {importResult.imported && (
                      <p className="text-xs">Imported {importResult.imported} records</p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex justify-end space-x-3 p-6 border-t bg-gray-50">
              <button
                onClick={closeModal}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  if (activeModal === 'AI_SPENDING') {
                    handleAISpendingImport();
                  } else if (activeModal && activeModal !== 'AI_SPENDING') {
                    handleFileImport(activeModal);
                  }
                }}
                disabled={isImporting || (
                  activeModal === 'AI_SPENDING' ? 
                    !aiSpendingText.trim() : 
                    !selectedFile || (activeModal === 'TRADING212_CSV' && !selectedPortfolioId)
                )}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 border border-transparent rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center"
              >
                {isImporting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Importing...
                  </>
                ) : (
                  'Import'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}