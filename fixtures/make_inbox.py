"""The inbox clients (fixtures/inbox) are built by make_cases.py with every other client; their data is in
case_data.py (and firm_clients.py for Alvarez and Holland).

Run: python fixtures/make_inbox.py   (rebuilds only the inbox folders and their answer keys)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

if __name__ == '__main__':
    from case_data import all_clients
    from make_cases import main
    main([c['id'] for c in all_clients() if c['folder'] == 'inbox'])
