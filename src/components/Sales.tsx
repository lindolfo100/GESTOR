import React, { useState, useEffect } from 'react';
import { collection, query, where, onSnapshot, doc, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { Plus, ShoppingCart, Search, Download } from 'lucide-react';
import { format } from 'date-fns';

export function Sales() {
  const { user } = useAuth();
  const [sales, setSales] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  const [formData, setFormData] = useState({
    customerId: '',
    date: new Date().toISOString().split('T')[0]
  });
  const [selectedItems, setSelectedItems] = useState<any[]>([]);
  const [currentProduct, setCurrentProduct] = useState('');
  const [currentQuantity, setCurrentQuantity] = useState(1);

  useEffect(() => {
    if (!user) return;

    // Listen to sales
    const qSales = query(collection(db, 'sales'), where('userId', '==', user.uid));
    const unsubSales = onSnapshot(qSales, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))
        .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setSales(data);
      setLoading(false);
    });

    // Listen to customers
    const qCustomers = query(collection(db, 'contacts'), where('userId', '==', user.uid), where('type', '==', 'customer'));
    const unsubCustomers = onSnapshot(qCustomers, (snapshot) => {
      setCustomers(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    // Listen to products
    const qProducts = query(collection(db, 'products'), where('userId', '==', user.uid));
    const unsubProducts = onSnapshot(qProducts, (snapshot) => {
      setProducts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    return () => {
      unsubSales();
      unsubCustomers();
      unsubProducts();
    };
  }, [user]);

  const handleAddItem = () => {
    if (!currentProduct || currentQuantity <= 0) return;
    
    const product = products.find(p => p.id === currentProduct);
    if (!product) return;

    if (currentQuantity > product.stock) {
      alert(`Quantidade indisponível. Estoque atual: ${product.stock}`);
      return;
    }

    const newItem = {
      productId: product.id,
      name: product.name,
      price: product.price,
      quantity: currentQuantity,
      subtotal: product.price * currentQuantity
    };

    setSelectedItems([...selectedItems, newItem]);
    setCurrentProduct('');
    setCurrentQuantity(1);
  };

  const handleRemoveItem = (index: number) => {
    const newItems = [...selectedItems];
    newItems.splice(index, 1);
    setSelectedItems(newItems);
  };

  const totalAmount = selectedItems.reduce((acc, item) => acc + item.subtotal, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!formData.customerId || selectedItems.length === 0) {
      alert("Selecione um cliente e adicione pelo menos um produto.");
      return;
    }

    const customer = customers.find(c => c.id === formData.customerId);
    if (!customer) return;

    try {
      const batch = writeBatch(db);

      // 1. Create Sale
      const saleRef = doc(collection(db, 'sales'));
      batch.set(saleRef, {
        userId: user.uid,
        customerId: customer.id,
        customerName: customer.name,
        items: JSON.stringify(selectedItems),
        totalAmount: totalAmount,
        date: new Date(formData.date).toISOString(),
        createdAt: new Date().toISOString()
      });

      // 2. Create Transaction (Income)
      const transactionRef = doc(collection(db, 'transactions'));
      batch.set(transactionRef, {
        userId: user.uid,
        type: 'income',
        amount: totalAmount,
        description: `Venda - ${customer.name}`,
        category: 'Vendas',
        date: new Date(formData.date).toISOString(),
        createdAt: new Date().toISOString()
      });

      // 3. Update Product Stock
      for (const item of selectedItems) {
        const productRef = doc(db, 'products', item.productId);
        const product = products.find(p => p.id === item.productId);
        if (product) {
          batch.update(productRef, {
            stock: product.stock - item.quantity
          });
        }
      }

      await batch.commit();
      closeModal();
    } catch (error) {
      console.error("Error saving sale: ", error);
      alert("Erro ao registrar venda.");
    }
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setFormData({
      customerId: '',
      date: new Date().toISOString().split('T')[0]
    });
    setSelectedItems([]);
    setCurrentProduct('');
    setCurrentQuantity(1);
  };

  const exportToCSV = () => {
    const headers = ['Data', 'Cliente', 'Total'];
    const csvData = filteredSales.map(s => [
      format(new Date(s.date), 'dd/MM/yyyy'),
      `"${s.customerName}"`,
      s.totalAmount
    ].join(','));
    
    const csvContent = [headers.join(','), ...csvData].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `vendas_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  const filteredSales = sales.filter(s => 
    s.customerName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) return <div>Carregando...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-2xl font-bold text-gray-900">Vendas</h2>
        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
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
          <button
            onClick={exportToCSV}
            className="inline-flex items-center justify-center px-4 py-2 border border-gray-300 shadow-sm text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50"
          >
            <Download className="mr-2 h-4 w-4" />
            Exportar
          </button>
          <button
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center justify-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-blue-600 hover:bg-blue-700"
          >
            <Plus className="mr-2 h-4 w-4" />
            Nova Venda
          </button>
        </div>
      </div>

      <div className="bg-white shadow overflow-hidden sm:rounded-md">
        <ul className="divide-y divide-gray-200">
          {filteredSales.map((sale) => (
            <li key={sale.id}>
              <div className="px-4 py-4 sm:px-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center">
                    <ShoppingCart className="h-5 w-5 text-gray-400 mr-3" />
                    <p className="text-sm font-medium text-blue-600 truncate">{sale.customerName}</p>
                  </div>
                  <div className="ml-2 flex-shrink-0 flex">
                    <p className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100 text-green-800">
                      {formatCurrency(sale.totalAmount)}
                    </p>
                  </div>
                </div>
                <div className="mt-2 sm:flex sm:justify-between">
                  <div className="sm:flex">
                    <p className="flex items-center text-sm text-gray-500">
                      {JSON.parse(sale.items).length} itens
                    </p>
                  </div>
                  <div className="mt-2 flex items-center text-sm text-gray-500 sm:mt-0">
                    <p>{format(new Date(sale.date), 'dd/MM/yyyy')}</p>
                  </div>
                </div>
              </div>
            </li>
          ))}
          {filteredSales.length === 0 && (
            <li className="px-4 py-8 text-center text-gray-500">Nenhuma venda encontrada.</li>
          )}
        </ul>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4 sm:p-0">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-4 py-5 sm:px-6 border-b border-gray-200">
              <h3 className="text-lg leading-6 font-medium text-gray-900">Nova Venda</h3>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Cliente</label>
                    <select
                      required
                      value={formData.customerId}
                      onChange={(e) => setFormData({...formData, customerId: e.target.value})}
                      className="mt-1 block w-full pl-3 pr-10 py-2 text-base border-gray-300 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm rounded-md border"
                    >
                      <option value="">Selecione um cliente</option>
                      {customers.map(c => (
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

                <div className="border-t border-gray-200 pt-4">
                  <h4 className="text-sm font-medium text-gray-900 mb-4">Adicionar Produtos</h4>
                  <div className="flex flex-col sm:flex-row gap-4 items-end">
                    <div className="flex-1 w-full">
                      <label className="block text-xs text-gray-500 mb-1">Produto</label>
                      <select
                        value={currentProduct}
                        onChange={(e) => setCurrentProduct(e.target.value)}
                        className="block w-full pl-3 pr-10 py-2 text-base border-gray-300 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm rounded-md border"
                      >
                        <option value="">Selecione um produto</option>
                        {products.filter(p => p.stock > 0).map(p => (
                          <option key={p.id} value={p.id}>{p.name} (Estoque: {p.stock} - {formatCurrency(p.price)})</option>
                        ))}
                      </select>
                    </div>
                    <div className="w-full sm:w-32">
                      <label className="block text-xs text-gray-500 mb-1">Qtd</label>
                      <input
                        type="number"
                        min="1"
                        value={currentQuantity}
                        onChange={(e) => setCurrentQuantity(parseInt(e.target.value) || 1)}
                        className="block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleAddItem}
                      className="w-full sm:w-auto inline-flex justify-center items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-gray-600 hover:bg-gray-700 focus:outline-none"
                    >
                      Adicionar
                    </button>
                  </div>
                </div>

                {selectedItems.length > 0 && (
                  <div className="mt-4">
                    <h4 className="text-sm font-medium text-gray-900 mb-2">Itens da Venda</h4>
                    <ul className="divide-y divide-gray-200 border border-gray-200 rounded-md">
                      {selectedItems.map((item, index) => (
                        <li key={index} className="px-4 py-3 flex justify-between items-center text-sm">
                          <div className="flex-1">
                            <span className="font-medium">{item.name}</span>
                            <span className="text-gray-500 ml-2">{item.quantity}x {formatCurrency(item.price)}</span>
                          </div>
                          <div className="flex items-center gap-4">
                            <span className="font-medium">{formatCurrency(item.subtotal)}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(index)}
                              className="text-red-500 hover:text-red-700"
                            >
                              Remover
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-4 flex justify-end">
                      <p className="text-lg font-bold text-gray-900">Total: {formatCurrency(totalAmount)}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="bg-gray-50 px-4 py-3 sm:px-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 border-t border-gray-200">
              <button
                type="button"
                onClick={closeModal}
                className="w-full inline-flex justify-center rounded-md border border-gray-300 shadow-sm px-4 py-2 bg-white text-base font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 sm:w-auto sm:text-sm"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                className="w-full inline-flex justify-center rounded-md border border-transparent shadow-sm px-4 py-2 bg-blue-600 text-base font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 sm:w-auto sm:text-sm"
              >
                Finalizar Venda
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
