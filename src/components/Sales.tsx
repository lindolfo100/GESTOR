import React, { useState, useEffect } from 'react';
import { collection, query, where, onSnapshot, writeBatch, doc, orderBy, updateDoc, deleteDoc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Trash2, ShoppingCart, Search, Download, Edit2, FileText } from 'lucide-react';
import { format } from 'date-fns';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function Sales() {
  const { user } = useAuth();
  const [sales, setSales] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  
  const [formData, setFormData] = useState({
    contactId: '',
    date: new Date().toISOString().split('T')[0],
    items: [] as { productId: string, name: string, quantity: number, price: number, stock: number }[]
  });

  useEffect(() => {
    if (!user) return;

    const qSales = query(collection(db, 'sales'), where('userId', '==', user.uid), orderBy('date', 'desc'));
    const qProducts = query(collection(db, 'products'), where('userId', '==', user.uid));
    const qContacts = query(collection(db, 'contacts'), where('userId', '==', user.uid), where('type', '==', 'customer'));

    const unsubSales = onSnapshot(qSales, (snapshot) => {
      setSales(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      setLoading(false);
    });

    const unsubProducts = onSnapshot(qProducts, (snapshot) => {
      setProducts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    const unsubContacts = onSnapshot(qContacts, (snapshot) => {
      setContacts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    return () => {
      unsubSales();
      unsubProducts();
      unsubContacts();
    };
  }, [user]);

  const handleAddItem = () => {
    setFormData({
      ...formData,
      items: [...formData.items, { productId: '', name: '', quantity: 1, price: 0, stock: 0 }]
    });
  };

  const handleRemoveItem = (index: number) => {
    const newItems = [...formData.items];
    newItems.splice(index, 1);
    setFormData({ ...formData, items: newItems });
  };

  const handleItemChange = (index: number, field: string, value: any) => {
    const newItems = [...formData.items];
    if (field === 'productId') {
      const product = products.find(p => p.id === value);
      if (product) {
        newItems[index] = { ...newItems[index], productId: value, name: product.name, price: product.price, stock: product.stock };
      }
    } else {
      newItems[index] = { ...newItems[index], [field]: value };
    }
    setFormData({ ...formData, items: newItems });
  };

  const calculateTotal = () => {
    return formData.items.reduce((acc, item) => acc + (item.price * item.quantity), 0);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (formData.items.length === 0) {
      alert("Adicione pelo menos um produto à venda.");
      return;
    }

    const contact = contacts.find(c => c.id === formData.contactId);
    if (!contact) return;

    try {
      const batch = writeBatch(db);
      const total = calculateTotal();
      const dateIso = new Date(formData.date).toISOString();
      const createdAt = new Date().toISOString();

      if (editingId) {
        // We'll just update the sale document for now.
        // Reconciling stock changes on edit is complex and omitted for this prototype.
        const saleRef = doc(db, 'sales', editingId);
        batch.update(saleRef, {
          contactId: contact.id,
          contactName: contact.name,
          items: formData.items.map(({ productId, name, quantity, price }) => ({ productId, name, quantity, price })),
          total,
          date: dateIso,
        });
      } else {
        // Check stock
        for (const item of formData.items) {
          if (item.quantity > item.stock) {
            alert(`Estoque insuficiente para o produto: ${item.name}`);
            return;
          }
        }

        // 1. Create Sale
        const saleRef = doc(collection(db, 'sales'));
        batch.set(saleRef, {
          userId: user.uid,
          contactId: contact.id,
          contactName: contact.name,
          items: formData.items.map(({ productId, name, quantity, price }) => ({ productId, name, quantity, price })),
          total,
          date: dateIso,
          createdAt
        });

        // 2. Create Income Transaction
        const transactionRef = doc(collection(db, 'transactions'));
        batch.set(transactionRef, {
          userId: user.uid,
          type: 'income',
          amount: total,
          description: `Venda #${saleRef.id.substring(0, 6).toUpperCase()} - ${contact.name}`,
          category: 'Vendas',
          date: dateIso,
          createdAt
        });

        // 3. Update Products Stock
        formData.items.forEach(item => {
          const productRef = doc(db, 'products', item.productId);
          batch.update(productRef, {
            stock: item.stock - item.quantity
          });
        });
      }

      await batch.commit();
      
      closeModal();
    } catch (error) {
      console.error("Error processing sale: ", error);
      alert("Erro ao processar venda.");
    }
  };

  const handleEdit = (sale: any) => {
    setFormData({
      contactId: sale.contactId,
      date: sale.date.split('T')[0],
      items: sale.items.map((item: any) => ({
        ...item,
        stock: products.find(p => p.id === item.productId)?.stock || 0
      }))
    });
    setEditingId(sale.id);
    setIsModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (window.confirm('Tem certeza que deseja excluir esta venda? (O estoque e o financeiro não serão revertidos automaticamente)')) {
      try {
        await deleteDoc(doc(db, 'sales', id));
      } catch (error) {
        console.error("Error deleting sale: ", error);
      }
    }
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
    setFormData({
      contactId: '',
      date: new Date().toISOString().split('T')[0],
      items: []
    });
  };

  const exportCSV = () => {
    const headers = ['Data', 'Cliente', 'Total', 'Itens'];
    const csvData = sales.map(s => [
      format(new Date(s.date), 'dd/MM/yyyy'),
      s.contactName,
      s.total.toFixed(2),
      s.items.map((i: any) => `${i.quantity}x ${i.name}`).join('; ')
    ]);
    
    const csvContent = [
      headers.join(','),
      ...csvData.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `vendas_${format(new Date(), 'yyyy-MM-dd')}.csv`;
    link.click();
  };

  const exportPDF = () => {
    const doc = new jsPDF();
    
    doc.setFontSize(18);
    doc.text('Relatório de Vendas', 14, 22);
    doc.setFontSize(11);
    doc.text(`Gerado em: ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, 14, 30);

    const tableColumn = ["Data", "Cliente", "Itens", "Total"];
    const tableRows = sales.map(s => [
      format(new Date(s.date), 'dd/MM/yyyy'),
      s.contactName,
      s.items.map((i: any) => `${i.quantity}x ${i.name}`).join(', '),
      formatCurrency(s.total)
    ]);

    autoTable(doc, {
      head: [tableColumn],
      body: tableRows,
      startY: 40,
      theme: 'striped',
      styles: { fontSize: 10 },
      headStyles: { fillColor: [59, 130, 246] }
    });

    doc.save(`vendas_${format(new Date(), 'yyyy-MM-dd')}.pdf`);
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  const filteredSales = sales.filter(s => 
    s.contactName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) return <div>Carregando...</div>;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-gray-900">Vendas</h2>
        <div className="flex space-x-3">
          <button onClick={exportPDF} className="inline-flex items-center px-4 py-2 border border-gray-300 shadow-sm text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50">
            <FileText className="mr-2 h-4 w-4" /> PDF
          </button>
          <button onClick={exportCSV} className="inline-flex items-center px-4 py-2 border border-gray-300 shadow-sm text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50">
            <Download className="mr-2 h-4 w-4" /> CSV
          </button>
          <button onClick={() => setIsModalOpen(true)} className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-blue-600 hover:bg-blue-700">
            <ShoppingCart className="mr-2 h-4 w-4" /> Nova Venda
          </button>
        </div>
      </div>

      <div className="bg-white shadow rounded-lg p-4">
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Search className="h-5 w-5 text-gray-400" />
          </div>
          <input
            type="text"
            placeholder="Buscar por cliente..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-md leading-5 bg-white placeholder-gray-500 focus:outline-none focus:placeholder-gray-400 focus:ring-1 focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
          />
        </div>
      </div>

      <div className="bg-white shadow overflow-hidden sm:rounded-lg">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Data</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Cliente</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Itens</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Total</th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Ações</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {filteredSales.map((sale) => (
              <tr key={sale.id}>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{format(new Date(sale.date), 'dd/MM/yyyy')}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{sale.contactName}</td>
                <td className="px-6 py-4 text-sm text-gray-500">
                  {sale.items.map((i: any) => `${i.quantity}x ${i.name}`).join(', ')}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-green-600">{formatCurrency(sale.total)}</td>
                <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                  <button onClick={() => handleEdit(sale)} className="text-gray-400 hover:text-blue-600 mr-4">
                    <Edit2 className="h-5 w-5" />
                  </button>
                  <button onClick={() => handleDelete(sale.id)} className="text-red-600 hover:text-red-900">
                    <Trash2 className="h-5 w-5" />
                  </button>
                </td>
              </tr>
            ))}
            {filteredSales.length === 0 && (
              <tr>
                <td colSpan={5} className="px-6 py-8 text-center text-gray-500">Nenhuma venda encontrada.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <div className="fixed z-50 inset-0 overflow-y-auto">
          <div className="flex items-end justify-center min-h-screen pt-4 px-4 pb-20 text-center sm:block sm:p-0">
            <div className="fixed inset-0 transition-opacity" aria-hidden="true">
              <div className="absolute inset-0 bg-gray-500 opacity-75" onClick={closeModal}></div>
            </div>
            <div className="inline-block align-bottom bg-white rounded-lg text-left overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle sm:max-w-3xl sm:w-full">
              <form onSubmit={handleSubmit}>
                <div className="bg-white px-4 pt-5 pb-4 sm:p-6 sm:pb-4">
                  <h3 className="text-lg leading-6 font-medium text-gray-900 mb-4">
                    {editingId ? 'Editar Venda' : 'Nova Venda'}
                  </h3>
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700">Cliente</label>
                        <select
                          required
                          value={formData.contactId}
                          onChange={(e) => setFormData({...formData, contactId: e.target.value})}
                          className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                        >
                          <option value="">Selecione um cliente...</option>
                          {contacts.map(c => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700">Data</label>
                        <input
                          type="date"
                          required
                          value={formData.date}
                          onChange={(e) => setFormData({...formData, date: e.target.value})}
                          className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                        />
                      </div>
                    </div>

                    <div className="mt-6">
                      <div className="flex justify-between items-center mb-2">
                        <h4 className="text-sm font-medium text-gray-900">Itens da Venda</h4>
                        <button type="button" onClick={handleAddItem} className="text-sm text-blue-600 hover:text-blue-500 flex items-center">
                          <Plus className="h-4 w-4 mr-1" /> Adicionar Produto
                        </button>
                      </div>
                      
                      {formData.items.map((item, index) => (
                        <div key={index} className="flex items-center space-x-2 mb-2">
                          <select
                            required
                            value={item.productId}
                            onChange={(e) => handleItemChange(index, 'productId', e.target.value)}
                            className="flex-1 border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                          >
                            <option value="">Selecione...</option>
                            {products.map(p => (
                              <option key={p.id} value={p.id}>{p.name} (Estoque: {p.stock})</option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min="1"
                            required
                            value={item.quantity}
                            onChange={(e) => handleItemChange(index, 'quantity', parseInt(e.target.value))}
                            className="w-24 border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                            placeholder="Qtd"
                          />
                          <input
                            type="number"
                            step="0.01"
                            required
                            value={item.price}
                            onChange={(e) => handleItemChange(index, 'price', parseFloat(e.target.value))}
                            className="w-32 border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                            placeholder="Preço"
                          />
                          <button type="button" onClick={() => handleRemoveItem(index)} className="p-2 text-red-500 hover:text-red-700">
                            <Trash2 className="h-5 w-5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="mt-4 pt-4 border-t border-gray-200 flex justify-between items-center">
                      <span className="text-lg font-medium text-gray-900">Total:</span>
                      <span className="text-2xl font-bold text-green-600">{formatCurrency(calculateTotal())}</span>
                    </div>
                  </div>
                </div>
                <div className="bg-gray-50 px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse">
                  <button type="submit" className="w-full inline-flex justify-center rounded-md border border-transparent shadow-sm px-4 py-2 bg-blue-600 text-base font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 sm:ml-3 sm:w-auto sm:text-sm">
                    {editingId ? 'Salvar' : 'Finalizar Venda'}
                  </button>
                  <button type="button" onClick={closeModal} className="mt-3 w-full inline-flex justify-center rounded-md border border-gray-300 shadow-sm px-4 py-2 bg-white text-base font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm">
                    Cancelar
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
