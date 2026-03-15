import React, { useEffect, useState } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { TrendingUp, TrendingDown, Package, Users, AlertTriangle } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { format, subMonths, startOfMonth, endOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';

export function Dashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState({
    income: 0,
    expense: 0,
    balance: 0,
    productsCount: 0,
    contactsCount: 0,
  });
  const [chartData, setChartData] = useState<any[]>([]);
  const [lowStockProducts, setLowStockProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;

    // Listen to transactions
    const qTransactions = query(
      collection(db, 'transactions'),
      where('userId', '==', user.uid)
    );

    const unsubTransactions = onSnapshot(qTransactions, (snapshot) => {
      let income = 0;
      let expense = 0;
      
      // Process chart data (last 6 months)
      const monthlyData: Record<string, { name: string; Receitas: number; Despesas: number }> = {};
      for (let i = 5; i >= 0; i--) {
        const d = subMonths(new Date(), i);
        const monthKey = format(d, 'yyyy-MM');
        monthlyData[monthKey] = {
          name: format(d, 'MMM', { locale: ptBR }),
          Receitas: 0,
          Despesas: 0
        };
      }

      snapshot.forEach((doc) => {
        const data = doc.data();
        const dataDate = new Date(data.date);
        
        // Current month stats
        const currentMonthStart = startOfMonth(new Date());
        const currentMonthEnd = endOfMonth(new Date());
        
        if (dataDate >= currentMonthStart && dataDate <= currentMonthEnd) {
          if (data.type === 'income') income += data.amount;
          if (data.type === 'expense') expense += data.amount;
        }

        // Chart data
        const monthKey = format(dataDate, 'yyyy-MM');
        if (monthlyData[monthKey]) {
          if (data.type === 'income') monthlyData[monthKey].Receitas += data.amount;
          if (data.type === 'expense') monthlyData[monthKey].Despesas += data.amount;
        }
      });

      setStats(prev => ({
        ...prev,
        income,
        expense,
        balance: income - expense
      }));
      
      setChartData(Object.values(monthlyData));
    });

    // Listen to products count and low stock
    const qProducts = query(collection(db, 'products'), where('userId', '==', user.uid));
    const unsubProducts = onSnapshot(qProducts, (snapshot) => {
      setStats(prev => ({ ...prev, productsCount: snapshot.size }));
      
      const lowStock: any[] = [];
      snapshot.forEach(doc => {
        const data = doc.data();
        if (data.stock <= 5) {
          lowStock.push({ id: doc.id, ...data });
        }
      });
      setLowStockProducts(lowStock.sort((a, b) => a.stock - b.stock));
    });

    // Listen to contacts count
    const qContacts = query(collection(db, 'contacts'), where('userId', '==', user.uid));
    const unsubContacts = onSnapshot(qContacts, (snapshot) => {
      setStats(prev => ({ ...prev, contactsCount: snapshot.size }));
      setLoading(false);
    });

    return () => {
      unsubTransactions();
      unsubProducts();
      unsubContacts();
    };
  }, [user]);

  if (loading) {
    return <div className="animate-pulse flex space-x-4">Carregando...</div>;
  }

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-gray-900">Visão Geral</h2>
      
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-white overflow-hidden shadow rounded-lg">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <TrendingUp className="h-6 w-6 text-green-500" />
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">Receitas (Mês)</dt>
                  <dd className="text-lg font-semibold text-gray-900">{formatCurrency(stats.income)}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow rounded-lg">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <TrendingDown className="h-6 w-6 text-red-500" />
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">Despesas (Mês)</dt>
                  <dd className="text-lg font-semibold text-gray-900">{formatCurrency(stats.expense)}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow rounded-lg">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <Package className="h-6 w-6 text-blue-500" />
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">Produtos no Estoque</dt>
                  <dd className="text-lg font-semibold text-gray-900">{stats.productsCount}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow rounded-lg">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <Users className="h-6 w-6 text-purple-500" />
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">Total de Contatos</dt>
                  <dd className="text-lg font-semibold text-gray-900">{stats.contactsCount}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white shadow rounded-lg p-6 lg:col-span-2">
          <h3 className="text-lg font-medium text-gray-900 mb-4">Fluxo de Caixa (Últimos 6 meses)</h3>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" />
                <YAxis tickFormatter={(value) => `R$ ${value}`} />
                <Tooltip formatter={(value: number) => formatCurrency(value)} />
                <Bar dataKey="Receitas" fill="#22c55e" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Despesas" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white shadow rounded-lg p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-medium text-gray-900">Alertas de Estoque</h3>
            <AlertTriangle className="h-5 w-5 text-amber-500" />
          </div>
          {lowStockProducts.length > 0 ? (
            <ul className="divide-y divide-gray-200">
              {lowStockProducts.map(product => (
                <li key={product.id} className="py-3 flex justify-between items-center">
                  <div>
                    <p className="text-sm font-medium text-gray-900">{product.name}</p>
                    <p className="text-xs text-gray-500">SKU: {product.sku || 'N/A'}</p>
                  </div>
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                    product.stock === 0 ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'
                  }`}>
                    {product.stock} em estoque
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="text-center py-6 text-gray-500 text-sm">
              Nenhum produto com estoque baixo.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
