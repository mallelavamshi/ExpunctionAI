"""The five hard clients (Nguyen, Whitfield, Pryor, Castillo, Brennan) are built by make_cases.py with every
other client, on the official blanks. Their hard parts now: faxed court papers (Nguyen, Brennan), a CR-43 with
two charges and a garbled OCR text layer (Whitfield), a scanned acquittal and a 2-page DPS history whose
disposition is on page 2 (Pryor), a scanned discharge and a case summary full of resets (Castillo), and a DA
letter faxed sideways (Brennan). The scan and photo effects live in case_paper.py.

Run: python fixtures/make_hard.py   (rebuilds only those five folders and their answer keys)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

if __name__ == '__main__':
    from make_cases import main
    main(['nguyen-tasha', 'whitfield-dana', 'pryor-jamal', 'castillo-rhea', 'brennan-skyler'])
