import React, { useState, useEffect } from 'react';
import { collection, query, where, onSnapshot, doc, setDoc, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { Save } from 'lucide-react';
import { formatCNPJ, validateCNPJ } from '../lib/utils';

export function Settings() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settingId, setSettingId] = useState<string | null>(null);
  
  const [formData, setFormData] = useState({
    companyName: '',
    cnpj: '',
    financeCategories: 'Vendas, Serviços, Salários, Impostos, Aluguel, Outros',
    productCategories: 'Eletrônicos, Roupas, Alimentos, Serviços, Outros'
  });

  useEffect(() => {
    if (!user) return;

    const fetchSettings = async () => {
      const q = query(collection(db, 'settings'), where('userId', '==', user.uid));
      const querySnapshot = await getDocs(q);
      
      if (!querySnapshot.empty) {
        const docData = querySnapshot.docs[0];
        setSettingId(docData.id);
        const data = docData.data();
        setFormData({
          companyName: data.companyName || '',
          cnpj: data.cnpj || '',
          financeCategories: data.financeCategories?.join(', ') || 'Vendas, Serviços, Salários, Impostos, Aluguel, Outros',
          productCategories: data.productCategories?.join(', ') || 'Eletrônicos, Roupas, Alimentos, Serviços, Outros'
        });
      }
      setLoading(false);
    };

    fetchSettings();
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    
    if (formData.cnpj && !validateCNPJ(formData.cnpj)) {
      alert('CNPJ inválido. Por favor, verifique o número digitado.');
      return;
    }

    setSaving(true);

    try {
      const settingsRef = settingId ? doc(db, 'settings', settingId) : doc(collection(db, 'settings'));
      
      await setDoc(settingsRef, {
        userId: user.uid,
        companyName: formData.companyName,
        cnpj: formData.cnpj,
        financeCategories: formData.financeCategories.split(',').map(c => c.trim()).filter(Boolean),
        productCategories: formData.productCategories.split(',').map(c => c.trim()).filter(Boolean),
        updatedAt: new Date().toISOString()
      }, { merge: true });
      
      if (!settingId) {
        setSettingId(settingsRef.id);
      }
      alert('Configurações salvas com sucesso!');
    } catch (error) {
      console.error("Error saving settings: ", error);
      alert("Erro ao salvar configurações.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div>Carregando...</div>;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-gray-900">Configurações da Empresa</h2>
      </div>

      <div className="bg-white shadow overflow-hidden sm:rounded-lg">
        <form onSubmit={handleSubmit} className="space-y-6 p-6">
          <div className="grid grid-cols-1 gap-y-6 gap-x-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-gray-700">Nome da Empresa</label>
              <input
                type="text"
                required
                value={formData.companyName}
                onChange={(e) => setFormData({...formData, companyName: e.target.value})}
                className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-gray-700">CNPJ</label>
              <input
                type="text"
                value={formData.cnpj}
                onChange={(e) => setFormData({...formData, cnpj: formatCNPJ(e.target.value)})}
                maxLength={18}
                placeholder="00.000.000/0000-00"
                className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-gray-700">Categorias Financeiras (separadas por vírgula)</label>
              <textarea
                rows={3}
                value={formData.financeCategories}
                onChange={(e) => setFormData({...formData, financeCategories: e.target.value})}
                className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
              />
              <p className="mt-2 text-sm text-gray-500">Ex: Vendas, Serviços, Salários, Impostos</p>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-gray-700">Categorias de Produtos (separadas por vírgula)</label>
              <textarea
                rows={3}
                value={formData.productCategories}
                onChange={(e) => setFormData({...formData, productCategories: e.target.value})}
                className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
              />
              <p className="mt-2 text-sm text-gray-500">Ex: Eletrônicos, Roupas, Alimentos</p>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
            >
              <Save className="mr-2 h-4 w-4" />
              {saving ? 'Salvando...' : 'Salvar Configurações'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
